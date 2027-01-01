import { sincePress, type SincePress } from '../lib/since-press';
import { useSaveFirst } from '../lib/save-first';
import { helpIn, orHeard, type Help } from '../lib/help-heard';
import { BubbleActs, UnderWaka } from "../components/UnderWaka";
import {openingJournalNow,type OpeningSelection} from '../lib/conversation-opening';
import { mayGoYet, useAgainByItself, usePressesGo } from "../lib/again-by-itself";
import {askAhead} from '../lib/opening-ahead';
import {keepOpener,keptOpener} from '../lib/chat-opener';
import { sameWords } from '../lib/same-words';
import {chatOnSubject,triedOn} from '../lib/chat-subjects';
import { startJourney } from '../lib/journey-performance';
import { AskWords, ReadingBubbleText, BubbleFoot, BubbleOf, fromRow, wordsOpen, type BubbleRow } from '../components/ReadingBubbleText';
import { PrincipleQuestion, type PrincipleOnward } from '../components/PrincipleQuestion';
import { usePrincipleCohort } from '../lib/use-principle-cohort';
import { pastedFiles } from '../lib/pasted';
import { takeHandedToHome } from '../lib/bar-handoff';
import { chooseCohortForSave, placeChosenSave, takeCohortChoice } from '../lib/cohort-placement';
import { enqueueBrought, enqueueWeekSaves, forgetWaitingSaves, inspirationBody, mayStillArrive, outboxTryFailed, reopenRefused, watchOutbox, weekOutboxWaiting, type OutboxNews } from '../lib/week-outbox';
import { useEditToLookAt, useSaveOutbox } from '../lib/use-save-outbox';
import { useCohortSeat } from '../lib/use-cohort-seat';
import { BroughtBack } from '../components/BroughtBack';
import { WhatStayed } from '../components/WhatStayed';
import { WeekBack } from '../components/WeekBack';
import { plainlyBack, useBroughtBack, useBroughtShown } from '../lib/brought-back';
import { useAnswersSpend, useSameLines, useStays } from '../lib/stay-on-line';
import { notifyBroadcastFeedChanged, useBroadcastFeed } from '../lib/use-together-door';
import { momentAt } from '../lib/week-moment';
import { PRINCIPLE_OVER_MAX, heldPrinciples, principleQuestion, principleVisitDone, principleVisitOpened, principleVisitVersion, subscribePrincipleVisit } from '../lib/principle-question';
import { textLang } from '../lib/text-lang';
import { firstPhoto, leadPicture, onlyAttachments } from '../components/SavedPhoto';
import type { LineContent } from '../components/LinePage';
import type { ApiPastThought } from '../lib/api/top-of-mind';
import { asksOrOffers, guessAsks, lineKind } from '../lib/line-asks';
import { askBeyond } from '../lib/same-thought';
import { overHere } from '../lib/over-here';
import { useNetworkGone } from '../lib/use-network-gone';
import type { GroundSaveCard } from '../components/GroundSaves';
import { PublicWord } from '../components/PublicChoice';
import { anyLit } from '../lib/lit-words';
import { otherWords } from '../lib/other-words';
import { fetchInspiration } from '../lib/api/inspirations';
import { correctAsked, leftPrinciple, markAskedSaid, type ApiAsked } from '../lib/api/top-of-mind';
import { LINE_MET_MS, useLineMet, useQuestionShown, whenInFront } from '../lib/line-met';
import { dayKey } from '../lib/archive-days';
import { useAllRead } from '../lib/all-read';
import { keepRead, standingId, stoodToday, useLineRead } from '../lib/lines-read';
import { useLastPress } from '../lib/last-press';
import { openingDay, opensAnotherDay } from '../lib/opening-day';
import { readToday, savedToday } from '../lib/read-today';
import { orStalled } from '../lib/or-stalled';
import { sameLanguage } from '../lib/stated-for';
import { useHomeVisit, useVisitRef } from '../lib/home-visit';
import { useSpaceUnder } from '../lib/space-under';
import { usePastThoughts } from '../lib/past-thoughts';
import { REACTION_WAIT_MS } from '../lib/kept-bubble';
import { readUnread, savedUnread, useUnreadSave } from '../lib/unread-save';
import { homePlace, mayBeStill, readsThere, stillUnheard, turnedLine, useStillDays } from '../lib/still-days';
import { beginAnew, calmIsPassed, passCalm } from '../lib/calm-passed';
import { useResting } from '../lib/resting';
import { talkedWhen, useLastTalk } from '../lib/last-talk';
import { withoutRefused } from '../lib/just-refused';
import { bodyAnswers } from '../lib/body-answer';
import { LANDING_MS, useFeltHere, useReactionDay } from '../lib/felt-here';
import type { LineReaction, LineReactionKind } from '../lib/line-reactions';
import { FeelFaces, FeltSays } from '../components/LineReactions';
import { answeredBy, saidAs } from '../lib/line-answers';
import { feltKept, feltSays as saysOf, useHeldFelt, usePrinciplesAsFelt, type ApiFelt, type ApiNear, type Feelable } from '../lib/felt-near';
import { feltSave } from '../lib/line-reactions';
import { notPutOff, putOff } from '../lib/put-off';
import { isTheSameSentence } from '../lib/same-thought';
import { LEAD_AWAY_MS, useHeldReading, useLeadGlow } from '../lib/held-lead';
/**
 * WAKA — the world. Home, at `/`.
 *
 * A mobile-first, full-viewport space you descend into, Inside Out's long-term
 * memory drawn literally. A ruler time-dial fixed at the bottom scrubs the
 * whole page through time.
 *
 * THE THREE LAYERS ARE THE THREE SECTIONS. `docs/data-model.md` is the
 * vocabulary of record and this page is its picture, top to bottom:
 *
 *   the sky            LAYER 2 — signals: evidence-backed signals. What is
 *                      `emerging` hangs overhead with the memories it cites
 *                      orbiting it, which is where a pattern's "why" is
 *                      finally readable.
 *   headquarters       LAYER 3 — the one top-of-mind artifact. Exactly one
 *                      per profile, so the poster is never one of several;
 *                      beneath it, the signals it stands on.
 *   the field          LAYER 1 — inspirations: every capture this profile
 *                      owns, one orb each, always the whole set.
 *
 * The horizontal axis is WHOSE wall you are standing on — agents to the left,
 * you at the origin, rooms to the right. The field never changes with it: the
 * ground is always your own archive ("3번째 섹션에서는 양옆 못 움직여야 해").
 *
 * A room reads its current members' public inspirations and owns its derived
 * signals and shared reading. Reflection answers remain personal; publishing
 * their parent inspiration does not publish those answers.
 *
 * Founder rulings implemented here, not decorated around:
 *   - Light is the only meaning channel. Glow = aliveness as a continuum;
 *     fading = losing light/saturation (frosted glass); size never encodes
 *     meaning; no numbers rendered (dates and "grounded in N pulses" prose
 *     excepted by ruling).
 *   - Motion explains the mechanism: the pour-in explains stratification
 *     (oldest sink deepest), the scrub lift-out explains "didn't exist yet".
 *   - Fading never deletes: dormant orbs stay as frosted sediment.
 *   - TAP IS FOCUS, NOT REARRANGEMENT. Nothing changes position on select:
 *     an orb's position already encodes its depth and age, and moving it
 *     would destroy the only spatial meaning the jar has. The camera moves
 *     instead, the orb blooms, its kin light up where they already sit.
 *
 * The orbs are glass SPHERES, not discs: light from the upper left, a shaded
 * terminator to the lower right, a bright rim arc, a cool counter-rim, a
 * specular, an inner luminous core and a contact shadow. All of that is
 * BAKED INTO OFFSCREEN SPRITES at load / skin switch / DPR change — the
 * frame loop never touches createRadialGradient, ctx.filter or shadowBlur.
 *
 * Rendering is one rAF loop over a single 2D canvas (OrbitBoard's regime):
 * per-frame state lives in refs and plain objects, React state holds only
 * discrete facts.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { flushSync } from "react-dom";
import { PrincipleRead } from "../components/PrincipleRead";
import { publicWebOrigin } from '../lib/public-origins';
import { createConversation, listConversations } from "../lib/api/conversations";
import { useChatStands } from "../lib/chat-stands";
import { DialogSurface } from "../components/DialogSurface";
import { SurfaceHeader, useNativeBack } from "../components/SurfaceHeader";
import { principleAnswers, principleSaves, strainingSave } from "../components/PrincipleEvidence";
import { useNavigate, useNavigationType } from "react-router-dom";
import { useViewNavigation } from '../lib/use-view-navigation';
import { EMPTY_VIEW, readViewLocation, resolveViewWall, viewHref, type ViewLocation, type ViewOpen } from '../lib/view-location';
import { InspirationSearch } from '../components/InspirationSearch';

import { useDismissAway } from "../lib/dismiss";
import { isEditableTarget } from "../lib/surface-input";
import type { Heap } from "../lib/give-to-waka";
import { useJustStart, wordsAreComing } from "../lib/just-start";
import { plainListText } from "../lib/pasted-list";
import { profileStorageKey, readProfileText, writeProfileText, type ProfileStorageScope } from "../lib/profile-storage";
import { dropOldTyped, keepTyped, lineKey, onlyTyped, readTyped, typedOfSave, typedTexts, useUnsentWords, wordsDidNotGo, wordsSeen, wordsWait } from "../lib/typed-answers";
import { lineBeingAnswered } from "../lib/line-being-answered";
import { dropConversationDrafts, leftUnsent } from "../lib/conversation-drafts";
import { useTopOfMindRefresh } from "../lib/use-top-of-mind-refresh";
import { atTheirOwn, useProfileListViews } from '../lib/list-view-state';
import { useInspirationProcessing } from '../lib/use-inspiration-processing';
import { useAuthoredSave, type AuthoredSaveIntent } from '../lib/use-authored-save';
import { useInspirationDraft } from '../lib/use-inspiration-draft';
import { useSettingsWrites } from '../lib/use-settings-writes';
import { DraftProblem, draftProblem, forkDraftAndClear } from '../lib/draft-problem';
import { supportedRecordingType, useAudioRecording } from '../lib/use-audio-recording';
import { ArchiveRecorderFallback, useArchiveClips } from '../lib/archive-recorder';
import { useVisits, HarvestReasons, HelpHere, PeopleList, PeopleTalk, ConversationPanel, ConversationsOverlay, HomePicture, InspirationAttachments, InspirationComposer, LinePage, PairShare, PastThoughts, PrincipleShare, PrinciplesOverlay, SavesOverlay, ThenNowShare, ShareSheet, SomebodyThere, fetchLatePieces, fetchLatePiecesWhenQuiet, bringHands, wakaHands } from '../components/home-pieces';
import { SecretAsk } from '../components/SecretAsk';
import { SECRET_ON, useSecret } from '../lib/waka-secret';
import { attachmentLabel } from '../lib/attachment-label';
import { Menu } from '../components/Menu';
import { usePageMenu } from '../lib/page-menu';
import { HomeActionIcon } from '../components/HomeActionIcon';
import { HomeBar } from '../components/HomeBar';
import { ReadingChanges } from '../components/ReadingChanges';
import { shareIsDone, sharedText, sharesWaiting, type WaitingShare } from '../lib/shares-waiting';
import { takeSharesIn } from '../lib/shares-come-in';
import { SharedPictures, readSharedOffer } from '../components/SharedPictures';
import { inspirationShareTarget, type ShareTarget } from '../lib/share-target';
import { type CreatureSpot } from '../components/CrossingCompanion';
import { bubbleNow } from '../lib/bubble-comes-along';
import { carryFromSave, carryToSave, raiseSheet } from '../lib/carry';
import { knows } from '../character/gesture';
import { onWakaFeels, wakaFeels } from '../lib/waka-feels';
import { FIRST_FEW, ownWords } from '../lib/own-words';
import { isHard } from '../lib/hard-words';
import { useLineFromBefore } from '../lib/line-from-before';
import { readingOf, SaidBack, SaidWhole } from '../components/SaidBack';
import { DUR, prefersStillness } from '../lib/motion';
import { BreathWords, ComesIn } from '../components/BreathWords';
import { toolName } from '../lib/tool-name';
import { ReviewEvidence } from '../components/ReviewEvidence';
import type { ApiSignalReviewEvidence } from '../lib/api/signals';
import { loadInspirationDraft, settleInspirationMediaDraft, type InspirationDraftMedia } from '../lib/inspiration-draft-store';
import { answerSaveReaction, correctSaveReaction, fetchUnsaidReaction, markLinkOpened, markReactionSaid, type CloseSave } from '../lib/api';
import { HOME_FIRST_PAGE } from '../lib/home-ahead';
import { useIntroductions } from '../lib/introductions';
import { answerHunch, fetchAnotherHunch, fetchHunch, type ApiHunch } from '../lib/api';
import { asksForAnother, guessOf, hadItsDays, newestGuess, putRight as guessPutRight, saidYesterday, stoodHere, useGuess, useStood } from '../lib/guess-turns';
import { feel } from '../lib/haptics';
import { createInspiration, declineHarvest, keepHarvest, listClaims, listHarvest, updateInspiration, type ApiClaim, type ApiHarvestCandidate, type HarvestReason } from '../lib/api';
import { wordsCanStand } from '../lib/note-words';
import { WorkingLights } from '../components/WorkingLights';
import { besideAddress, inspirationPreview, linkCalls, shownPreview } from '../lib/inspiration-preview';
import { candidateSaveRequestId } from '../lib/harvest';
import { inspirationInputMedia, inspirationWithPendingLink, removeInspirationLink } from '../lib/inspiration-input';
import { inspectInspirationPhoto, PHOTO_ACCEPT, PhotoRefused } from '../lib/inspiration-photo';
import { cleanedForUpload } from '../lib/clean-upload';
import { smallPicture } from '../lib/small-picture';
import { uploadInspirationMedia } from '../lib/inspiration-media-upload';
import { restoreInspirationDraft, settleInspirationDraft } from '../lib/authored-save-drafts';
import { AuthoredSaveNotice, saveRetries } from '../components/AuthoredSaveNotice';
import { LiveWord } from '../components/LiveWord';
import { BubbleHeard } from '../components/BubbleHeard';
import { acceptsReadingSnapshot } from "../lib/reading-snapshot";
import { DAY_MS } from "../lib/num";
import { onViewportSettle, renderScale } from "../canvas/scale";
import { useEditing } from "../space/editing";
import { deriveAgentChrome } from "../space-kinds/agent";
import { bakePalette, type Palette } from "../canvas/palette";
import { FILM_CSS_PX } from "../canvas/ramp";
import { inspectAttachmentFile, FileRefused } from "../lib/api/file-accept";
import { deleteAccount } from "../lib/api/auth";
import { canKeep, KEEP_FILE_LIMIT, KEEP_WORDS_LIMIT, whyNotKept, type KeepReadiness } from "../lib/keep-ready";
import { useNeedsAiYes } from "../lib/ai-yes";
import { dictationAvailable, dictationErrorKey, useDictation } from "../lib/use-dictation";
import { isMobileBuild } from "../lib/platform";
import { useImageWords } from "../lib/use-image-words";
import { type SavedMoment, KEPT_STAY_MS, LINE_STAY_MS, readFor, comesToMind, momentSays, momentShown, savedMoment, wroteThen } from "../lib/kept-bubble";
import { keptKey, useKeptLines, type KeptKey } from "../lib/kept-lines";
import { PairToFind } from "../components/PairToFind";
import { usePairToFind } from "../lib/pair-to-find";
import { useBeside } from '../lib/beside';
import { useHomeScreenOffer, useHomeScreenWay } from "../lib/home-screen";
import { HomeScreenOffer } from "../components/HomeScreenOffer";
import { NoticesOffer } from "../components/NoticesOffer";
import { useNoticesOffer } from "../lib/notices";
import { forgetCardLine, forgetGoneCardLines, WAKA_CARD_OPEN, WAKA_CARD_PATH } from "../lib/waka-card";
import { FilmOffer } from "../components/FilmOffer";
import { LastNightLine } from "../components/LastNightLine";
import { useLastNight } from "../lib/last-night";
import { forgetFilmPick, forgetGoneFilmPicks, SEASON_FILM_OPEN, SEASON_FILM_PATH, useSeasonFilmOffer } from "../lib/season-film";
import { PrinciplesAsterisk } from "../components/PrinciplesAsterisk";
import { useOpenClaimsLink } from "../lib/open-claims-link";
import { ClaimSlip } from "../components/ClaimSlip";
import { AgentPick } from "../components/AgentPick";

import { useMeasured } from "../canvas/measured";
/* THE CANVAS SIDE OF `SimApi`, which used to be 5,637 lines of this file.
   `startSimulation` is the loop; `SimApi` and `FieldAudit` are its published
   surfaces and moved with it because they ARE its export list. `Carry` is a
   shape that used to be written twice — once as an inline type on a `useRef`
   here and once in the loop's own teardown. (`GroupCacheEntry` was the
   second such shape and is gone with rooms: the loop declared it, this file
   imported it back to type a map that nothing ever filled, and the whole
   round trip existed to keep one `w.kind === "group"` branch compiling.) See
   the header of `canvas/simulation.ts` for why the cut is here and nowhere
   else in this file. */
import {
  startSimulation,
  SELF_WALL_NAME,
  UNWIND_MS,
  type Carry,
  type FieldAudit,
  type SimApi,
} from "../canvas/simulation";
import { setStanding as publishStanding } from "../lib/standing";
import { whyFailed as sayWhyFailed, whyOf } from "../lib/why-failed";
import { spaceKey, type Space } from "../space-kinds";
import { pourSignature } from "../space/pour-signature";
import { posterWords } from "../space/top-of-mind/poster";
import {
  deriveAmbition,
  formingWords,
  type Adopted,
  type JarNote,
  type WallChrome,
  type Provenance,
} from "../space/top-of-mind/board";
import { colorBall } from "../space/inspiration/field";
import {
  makeBall,
  seedOf,
  skyOf,
  type Ball,
  type BornSeed,
} from "../space/inspiration/orb";
import { showsDebug } from "../lib/dev-build";
import type { AgentBundle } from "../lib/agent-contract";
/* THE ONLY TWO IMPORTS IN THE PRODUCT THAT REACH INVENTED DATA, and they are
   deliberately on their own lines so that a grep for `lib/fixture` over `src/`
   returns this page and nothing else. Both are read in exactly one place —
   `loadAgentWalls` and the archive fetch's catch — and both are dev-gated
   there. If a third of these ever appears, the question to ask is not whether
   it compiles but which screen is now capable of showing a person a memory
   they never had. */
import { offlineHome, type OfflineHome } from "../lib/fixture/offline-home";
import {
  agoWords,
  clockWords,
  dateStamp,
  dateWords,
  dialMonth,
  dialYear,
  monthTag,
  monthName,
} from "../lib/words";
import { isMessageKey, formatMessage, normalizeSupportedLocale, t } from "../lib/locales";
import type { MessageKey } from "../lib/locales";

import {
  fetchPrinciples,
  finalizeAttachment,
  presignAttachment,
  uploadToPresignedUrl,
  deleteInspiration,
  createFeedback,
  releaseSignal,
  dismissTopOfMindEntry,
  restoreTopOfMindEntry,
  releaseTopOfMindEntry,
  /* `updateInspiration` HAD TWO CALLERS and lost both: the memory's own
     editor (which sent `text`) and `togglePublic` (which sent `visibility`).
     Its one caller here now is the harvest keep, which corrects the words of
     a save it already made rather than making a second (`keepCandidate`). */
  /* `ApiGroupMember` and `ApiGroupSummary` STOOD HERE and were the last two
     room shapes this file named; `ApiGroupFieldInspiration` was the third,
     below. All three were imported solely to TYPE EMPTY REFS the simulation
     declared as required options. With the loop's group branches out, the
     refs are gone, the types are gone, and `lib/api/groups.ts` — which had no
     other reader and no route behind it — goes with them. */
  deletePrinciple,
  disputePrinciple,
  undoPrincipleDispute,
  reorderPrinciples,
  updatePrinciple,
  type ApiPrinciple,
  ApiError,
  type ApiInspiration,
} from "../lib/api";
import { FEW_SAVES, bringInImports, bringInWords, importAnswered, rememberImportAnswer, siftNotes, type ImportDoor } from "../lib/day-one-import";
import { pairLast, readBrought } from "../lib/many-notes";
import { BringNotes, type NotesToBring } from "../components/BringNotes";
import { ImportAsk, ImportPickers } from "../components/ImportAsk";
import { FirstAsk } from "../components/FirstAsk";
import { LoadingHome } from "../components/LoadingHome";
import { UntilDrawn } from "../components/UntilDrawn";
import { useLeaving } from "../components/StillPublic";
import { ReadingPausedNotice } from "../components/ReadingPausedNotice";
import { useReadingPaused } from "../lib/use-reading-paused";
import {
  loadInspiration,
  loadInspirations,
  beyondOf,
  loadTopOfMind,
  loadTopOfMindVersion,
  loadSignal,
  loadSignals,
  toInspirationDetail,
  type Inspiration,
  type InspirationDetail,
  type Entry,
  type Evidence,
  type Signal,
  type TopOfMind,
} from "../lib/data";
import { RECEIPTS } from "../lib/receipts";
import { forgetSignedInHere, useOptionalAuth } from "../lib/auth-context";

import "../styles/home.css";
/* THE CONVERSATION'S OWN SHEET, loaded here because the conversation is part
   of the world now. It used to be imported by `pages/Chat`, and deleting that
   page took the entire stylesheet out of the bundle with it — the transcript
   rendered with no styling at all for one commit. A surface that moves has to
   bring its sheet. */
import "../styles/chat.css";
import { PAGE_LEAVING_EVENT, veilElement, whenVeiled } from '../lib/veil';
import { linkSite, writing } from '../lib/compose-blocks';
import { pinDocumentScroll } from '../lib/pin-document';
import { useFocusComesBack } from '../lib/desk-focus';
import { useSpaceForWords } from '../lib/space-for-words';
import { arrives, stillCommitted, type CommittedTalk } from '../lib/committed-talk';

/**
 * How many dates the dial will list before it rolls up a grain — days to
 * months, months to years. Ten is what fits under the word without the list
 * becoming a thing you scroll, which would be the hunt all over again.
 */
const DIAL_STOPS = 10;
const REVIEW_CARD_LIMIT = 5;
const NONE_REFUSED: readonly string[] = [];
/** How long the first line takes to come up: by then it is what they read, and nothing takes its place. */
const OPENING_MS = 600;
/** How long a question is there before it is one they are reading. */
const HELD_MS = 300;
const asksIt = (row: Entry) => lineKind(row.body) === 'asks';
/** The first place on home: a thought, a question, that WAKA rests, that it is too soon, or that there is nothing to say. */
type FirstPlace = 'loading' | 'says' | 'asks' | 'rests' | 'soon' | 'quiet';
/** What a thought behind the first is called, by what its own words do. */
/** The dot of what a face keeps near. */
const nearKey = (row: ApiNear) => `near:${row.near}:${row.id}` as const;
/** A memo brought up with nothing said of it, that they asked not to be brought here again. */
const broughtAgain = (moment: SavedMoment, refused: readonly string[]) => moment.kind === 'link' && !moment.why && refused.includes(feltSave(moment.save.id));
const KIND_OF = { says: 'kindAlso', asks: 'kindQuestion', offers: 'kindTry' } as const;
/**
 * HOW LONG THE CREATURE HOLDS ITS OFFER UP BEFORE GOING BACK TO THE READING.
 *
 * Founder: "the time to go back to the top of mind should be so much shorter,
 * like half what it is right now."
 *
 * Six seconds was argued from reading speed — four to read the sentence, a
 * beat to reach for it — and that reasoning is about the wrong thing. The
 * sentence is five words and the person pressed the creature a moment ago,
 * so they are not reading it cold; they are deciding, and a decision not
 * made in three seconds is a no. What the extra three seconds actually did
 * was hold the ONE THING THIS SCREEN IS FOR off the screen — the top of mind
 * is the product's output and the offer is an interruption of it, however
 * welcome. An interruption should be the shorter of the two.
 */
/* HOW LONG THE CREATURE STAYS BRIGHT AFTER A PRESS. Long enough to cover the
   fetch on a normal connection, so the light and the sentence read as one
   event rather than two. */
const LIT_MS = 1400;
/** How long the creature waits for a line that has not answered, before it comes on its own. */
const LINE_FIRST_MS = 400;
/** How long home's first line waits for the read that may take its place (see `firstLineHeld`). */
const FIRST_LINE_WAIT_MS = 3000;
/** A line about a save has been said once it has stood in front of them this long. */
const SAID_MS = 150;
/** How far the creature is pulled right, in CSS px, before the pull is the walk to Principles. */
const CREATURE_PULL = 56;
/** How long a brought-in save's light takes to rise from the bar into the
    creature; `.waka-import-light`'s animation is the same length. */
const IMPORT_FLIGHT_MS = 1100;
/** How long a save may hold the note before it goes on by itself in the
    outbox (`week-outbox`) and the next one can be written. */
const DIRECT_SAVE_MS = 3_000;
/** Words that need somebody do not stand on their page that long: home has the way (`lib/help-heard`). */
const directFor = (text: string): number => helpIn(text) ? 600 : DIRECT_SAVE_MS;
/** How long "Reading them now…" waits for the hunch or the reading before the
    bubble goes back to its own line (the hunch poll asks for 30 seconds). */
const IMPORT_READING_MS = 45_000;
/** How long the line saying what did not come in stands above the bar. */
const IMPORT_NOTICE_MS = 10_000;
/** They all came in, said over the bar where a line stands in the bubble: read once, then gone by itself. */
const IMPORT_ALL_IN = 'worldBubbleKept' as const;
const IMPORT_ALL_IN_MS = 4_000;

/* HOW LONG A PAUSE IN TYPING COUNTS AS FINISHING A NAME. Long enough that
   a normal hesitation mid-word does not write, short enough that closing
   the card straight after typing cannot beat it. */
const NAME_SETTLE_MS = 700;
/** How long what waited may be arriving before home says that it is sending. */
const BACK_ONLINE_MS = 2_500;
/**
 * HOW LONG THE BUBBLE STAYS DOWN WHILE THE CREATURE CHANGES FORM.
 *
 * Founder: "when the character is spinning from me to my agent, the speech
 * bubble should be gone and it should reappear."
 *
 * Right, and the canvas already agreed with them: the form change hides
 * inside a half turn, and the comment on it forbids any frame where two
 * creatures are both in focus. The bubble was the one part of the companion
 * that did not turn — it hung in the air, unchanged, over a body dissolving
 * into somebody else's, and announced that the words and the creature were
 * two unrelated objects.
 *
 * It covers the turn (`UNWIND_MS`) rather than the dissolve (`FORM_FADE_MS`),
 * because what the eye follows is the turn: the dissolve finishes while the
 * creature is still facing away, and bringing the bubble back then would put
 * words over the back of its head.
 */
const FORM_HUSH_MS = UNWIND_MS;
/**
 * WHAT IS LEFT OF THE SKY'S NUMBERS.
 *
 * The tuning the ENGINE reads — the orbital period and width, the emergence,
 * the nesting, the clustering threshold — moved with it to
 * `space/signal/sky-engine.ts`. The tuning the PAINTER reads went a step
 * further and moved into `space/signal/sky-paint.ts`, which now owns the one
 * number only it ever used (how much a satellite dims behind its candidate).
 * `FOCUS_POP`, `NEB_CORE` and `CONDENSE_MS` are imported back from the engine
 * rather than written down twice, and so is `FOCUS_DIM` — which the painter
 * and this page's DOM sync both read, and which would be a candidate whose
 * words and whose light disagreed about being the subject if they ever drifted
 * apart. What remains below is the page's own: read by what the page still
 * lays out itself and by nothing else.
 */

// ---------------------------------------------------------------------------
// THE SPECIES: one companion, many beings
// ---------------------------------------------------------------------------

/* rgbToHsl went with the tint pairs: it existed to pick the lighter end of a
   gradient pair, and there are no pairs left to pick between. */


/**
 * Mark passages INSIDE the memory rather than lifting them out of it.
 *
 * A spark is not a section — it is a sentence of the text that carried the
 * reading, and the honest way to show that is the way a person marks their own
 * book: a line under the words where they sit. Two tiers: `source` is the
 * passage that fed a top-of-mind (a wash and a line), `spark` is a passage the
 * judge picked out (a line alone).
 *
 * Matching normalises whitespace and NEVER approximates: a snippet that does
 * not appear verbatim is simply not marked, because a highlight in the wrong
 * place is a lie about what was said.
 */
function markPassages(
  text: string,
  marks: Array<{ text: string; tier: "source" | "spark" }>,
): JSX.Element {
  /* a whitespace-collapsed copy, remembering where each character came from */
  const norm: string[] = [];
  const at: number[] = [];
  let wasSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === " " || ch === "\n" || ch === "\t" || ch === "\r") {
      if (wasSpace || norm.length === 0) continue;
      norm.push(" ");
      at.push(i);
      wasSpace = true;
    } else {
      norm.push(ch);
      at.push(i);
      wasSpace = false;
    }
  }
  const hay = norm.join("");
  const spans: Array<{ a: number; b: number; tier: "source" | "spark" }> = [];
  /* the stronger tier claims its ground first */
  const ordered = [...marks].sort((x, y) => (x.tier === y.tier ? 0 : x.tier === "source" ? -1 : 1));
  for (const m of ordered) {
    const needle = m.text.replace(/\s+/g, " ").trim();
    if (needle.length < 6) continue;
    const hit = hay.indexOf(needle);
    if (hit < 0) continue;
    const a = at[hit];
    const b = (at[hit + needle.length - 1] ?? a) + 1;
    if (spans.some((sp) => a < sp.b && b > sp.a)) continue; /* no double marks */
    spans.push({ a, b, tier: m.tier });
  }
  if (spans.length === 0) return <>{text}</>;
  spans.sort((x, y) => x.a - y.a);
  const out: Array<JSX.Element | string> = [];
  let cursor = 0;
  spans.forEach((sp, i) => {
    if (sp.a > cursor) out.push(text.slice(cursor, sp.a));
    out.push(
      <mark key={`m${i}`} className={`jar-mark jar-mark--${sp.tier}`}>
        {text.slice(sp.a, sp.b)}
      </mark>,
    );
    cursor = sp.b;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return <>{out}</>;
}



// ---------------------------------------------------------------------------
// Walls: the horizontal axis, and what stands on it (v10)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// AGENT WALLS — each rebuilt from its agent's OWN layers
// ---------------------------------------------------------------------------

/**
 * THE WALLS TO THE LEFT — real profiles, each carrying its own stack.
 *
 * Every layer endpoint takes `?profile=` and a human session is admin over
 * every profile in its account, so an agent's wall is built from the agent's
 * OWN inspirations, signals and top of mind. (A long-dead comment here said
 * the contents were "not reachable yet" — it outlived the fetch below by
 * weeks and sent one investigation hunting for a missing endpoint that has
 * existed all along. A wall whose fetch fails stands empty rather than
 * borrowing anything; a wall that is APPROACHED refetches, see `loadWall`.)
 *
 * The mocks are the founder's own two from the meeting, and they appear ONLY
 * in an unsigned local preview. Signed-in accounts always show their real
 * profiles, including an empty roster or a failed read.
 */
// Palette + sprites (rastered once at load and on DPR change, never per frame)
// ---------------------------------------------------------------------------



// ---------------------------------------------------------------------------
// Ambition fallback chain
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// THE OFFLINE FIXTURE — the world with nothing behind it
// ---------------------------------------------------------------------------

/**
 * ====================== A FIXTURE, AND ONLY ON FAILURE ======================
 *
 * The database this app talks to can be somebody else's for an afternoon — a
 * schema pushed underneath a running server, every authenticated call 500 —
 * and when that happens there is nothing to draw and no frontend work can be
 * looked at, let alone judged. That is a backend-side situation; this is how
 * the surface stops being blocked by it.
 *
 * FOUR RULES, AND THEY ARE THE WHOLE DESIGN. An earlier version of this idea
 * spread twenty-four invented memories through the owner's real archive and a
 * check then passed a broken build because it counted forty-eight against
 * twenty-four saved. That is the failure mode, and every rule here exists
 * because of it:
 *
 *   1. DEV ONLY. `showsDebug()`, the same rule the Debug pill and the mock
 *      agent walls obey, and the same rule the page itself is gated on — a
 *      production visitor is redirected out of /jar before any of this is
 *      reachable at all.
 *   2. ONLY ON FAILURE, AND NEVER A DEFAULT. Nothing here is constructed
 *      until the archive fetch has actually rejected: `offlineHome()` is
 *      called from one catch and from nowhere else, and every memory below
 *      lives inside its body rather than at module scope, so an app whose API
 *      answers never allocates a single one of them.
 *   3. NEVER MERGED. It is one source or the other. When this world is taken
 *      up it REPLACES everything — the archive, the sky, the poster, the peek
 *      row — and every other fetch still in flight is dropped on arrival. A
 *      fixture memory can therefore never stand beside a real one, in the
 *      field or in a count.
 *   4. VISIBLY MARKED, AND IT NEVER WRITES. While this is what you are
 *      looking at, one quiet line says so and says that nothing is being
 *      kept; the mouth still opens and still drops an orb into the ground so
 *      the gesture can be exercised, but it does not ask a server to save
 *      anything and does not pretend one agreed.
 *
 * The shapes are the API's own, to the field — see `lib/api/` — so the swap
 * is invisible to everything downstream: the ball constructor, the sky, the
 * peek election and the panel all read exactly what they read from the wire.
 *
 * ==========================================================================
 */


/**
 * A panel's ENTIRE content, resolved before it is ever rendered. The panel
 * appears once, whole, and never reflows under the reader: no placeholder
 * text swapping for real text, no sections arriving late. `partial` marks the
 * one honest degradation — the network failed or took too long, so the
 * preview stands alone and says so.
 */
interface PanelData {
  id: string;
  detail: InspirationDetail | null;
  partial: boolean;
  /** The full read is still in flight after the panel gave up waiting for it
      (the two-second rule below), or an edit is reading the words fresh: the
      panel says "Opening this note…" and takes the detail when it lands. */
  pending?: boolean;
  /** A memory with no detail (one kept a moment ago, or a fixture's) whose
      words were just kept: what it now says, so the card shows them and the
      next edit starts from them. */
  keptText?: string;
}

/**
 * THE DRAWER LEAVES THE WORLD'S COORDINATE SYSTEM.
 *
 * The quick line belongs to the seam: its layer takes the camera's offset
 * every frame, so the line hangs off the field's top edge and scrolls away as
 * you descend. A DRAWER wants none of that. It is stuck to the bottom of the
 * SCREEN, and every ancestor between it and the screen is something that
 * moves — the camera translates the mouth layer, and opening the drawer moves
 * the world besides.
 *
 * Two narrower fixes were tried and both were wrong. `position: fixed` does
 * nothing while an ancestor carries a transform, because a transform makes
 * itself the containing block for fixed descendants. And cancelling the
 * camera on the mouth layer fixed the case I could reproduce and not the
 * founder's — it assumed the transform was the only thing moving, which is a
 * guess about which ancestor is at fault when the honest answer is that it
 * should not matter which.
 *
 * So the drawer renders into `.jar` — the world's own root — which is above
 * every moving layer inside it and is itself `position: fixed; inset: 0` with
 * no transform of its own. Nothing between the drawer and the viewport can
 * move it, whatever the world does next.
 *
 * `.jar` rather than `document.body`, which was the first attempt and looked
 * right until you saw it: every `--jar-*` token is defined ON `.jar`, so a
 * drawer parented to the body lost the whole palette and rendered as
 * transparent text over the world — the sheet, its lit lip and its sunken
 * well all resolved to nothing. The host has to be inside the scope that
 * defines the design, and outside everything that moves.
 *
 * The resting line stays exactly where it was, in the layer built for it:
 * this branch is only ever taken while the drawer is out. A null host is the
 * first render, before the ref is attached, and renders inline — which is
 * where the quick line lives anyway, so nothing flashes.
 */
/* What is NOT "outside" for each sheet: the sheet, and the control that
   opens it — pressing that again is the control's own toggle, not a
   dismissal, and treating it as one closes and reopens in the same press.

   `KEEP_SHEET` IS GONE WITH ITS TWO SHEETS. It read `[".jar-settings",
   ".jar-seek"]` and guarded the space-settings panel and the join sheet,
   both of which went with rooms on 2026-10-12. CORRECTION (2026-10-15): this
   said `.jar-settings` "is still WORN — the search sheet and the composer's
   asks use the class". IT IS NOT. Both of those wear `.jar-seek`; no markup
   in `src` carries the bare class. (`.jar-settings-warn` was named here as
   the surviving suffixed one; it has since been deleted with the dialog that
   wore it — `SettingsPanel`'s own trouble line wears `waka-account-failed`.)
   Nothing
   registers a dismissal against it either, so a list naming it here would
   have been a guard for no hook on a class with no wearer. */
const KEEP_PROV = [".jar-prov-room", ".jar-panel"] as const;

/* An address that opens a page over home needs that page as soon as it needs home. */
if (typeof window !== 'undefined' && (window.location.pathname !== '/' || window.location.search !== '')) void fetchLatePieces();

export default function HomePage(): JSX.Element {
  /* No gate. This is home now — it is what a signed-in person lands on, in
     every build. The dev gate that used to stand here existed while this was
     a prototype living beside the real surface; the only things still behind
     `showsDebug()` are the offline fixture and the mock walls, which is where
     that gate belongs. */
  const auth = useOptionalAuth();
  const storageScope = useMemo<ProfileStorageScope | null>(() =>
    auth?.account?.id && auth.profile?.id
      ? { accountId: auth.account.id, profileId: auth.profile.id } : null,
  [auth?.account?.id, auth?.profile?.id]);
  // Unmount the old world's caches, readers and writers at an identity change.
  return <HomeExperience key={profileStorageKey(storageScope, "world") ?? "anonymous"} storageScope={storageScope} />;
}

/* THE ARCHIVE'S RECORDER AROUND THE WORLD, NOT IN IT (review, 2026-10-22):
   its clock ticks every second while it records, and as the world's own
   state that re-rendered the whole of it each time. As a provider around it,
   a tick re-renders the provider and its readers; the world is `children`
   and is left alone. The app-level recording boundary retains pending clips
   for their original signed-in profile across identity changes. */
function HomeExperience({ storageScope }: { storageScope: ProfileStorageScope | null }): JSX.Element {
  return <ArchiveRecorderFallback><HomeScreen storageScope={storageScope} /></ArchiveRecorderFallback>;
}

function HomeScreen({ storageScope }: { storageScope: ProfileStorageScope | null }): JSX.Element {
  const viewNavigation = useViewNavigation(storageScope ? `${storageScope.accountId}:${storageScope.profileId}` : 'fixture');
  const viewNavigationRef = useRef(viewNavigation); viewNavigationRef.current = viewNavigation;
  const restoringViewRef = useRef(true), requestedViewRef = useRef(viewNavigation.view);
  requestedViewRef.current = viewNavigation.view;
  const [atWall, setAtWall] = useState<Space>({ kind: "self", id: "", name: SELF_WALL_NAME, col: 0 });
  const memoryProfileId = storageScope?.profileId;
  const memoryScope = useMemo(() => storageScope && memoryProfileId ? {
    accountId: storageScope.accountId, profileId: memoryProfileId,
  } : null, [storageScope, memoryProfileId]);
  const memoryScopeRef = useRef(memoryScope); memoryScopeRef.current = memoryScope;
  const composerDraft = useInspirationDraft(memoryScope);
  /* THE PAGE THEY SAVED FROM IS NOT OPENED AGAIN, EMPTY (2026-12-29). Signed
     out as Save was pressed, the save waits and goes by itself; signing back
     in returned them to its page with nothing on it, which reads as lost. */
  const savedAsItEnded = useRef(Boolean(memoryScope && viewNavigation.view?.compose && weekOutboxWaiting(memoryScope)));
  const [preparingInspiration, setPreparingInspiration] = useState(false);
  const [uploadingMediaId, setUploadingMediaId] = useState<string | null>(null);
  const [checkingFiles, setCheckingFiles] = useState(false);
  const checkingFilesCount = useRef(0), fileOwnerEpoch = useRef(0);
  const preparingInspirationRef = useRef(false), composerEpoch = useRef(0);
  const uploadController = useRef<AbortController | null>(null);
  const onRecorded = useRef<(file: File) => Promise<void>>(() => Promise.resolve());
  const recording = useAudioRecording(file => onRecorded.current(file));
  /* THE ARCHIVE'S RECORDER LIVES HERE TOO (L12), not in `SavesOverlay`: this
     page outlives the archive, so a clip still finishing when the archive
     closes or remounts is attached to its note and its failure said here.
     It sits in `ArchiveRecorderProvider` around this world (see
     `HomeExperience`), so its per-second clock re-renders the archive only;
     this world reads `useArchiveClips`, which changes a few times a
     recording. */
  /* ONE MICROPHONE AT A TIME. The archive can stand over an open notepad
     (`?compose=1&open=saves`), so both recorders can be on screen; each
     refuses to start while the other is recording or finishing, and its
     Record is disabled while it would refuse. */
  const archiveClips = useArchiveClips();
  const notepadLive = recording.phase !== 'idle', blockArchive = archiveClips.setBlocked;
  /* before paint, so the archive's Record is refused in the same frame the
     notepad's microphone is asked for */
  useLayoutEffect(() => { blockArchive(notepadLive); }, [notepadLive, blockArchive]);
  const notepadRecordBlocked = archiveClips.active;
  const startNotepadRecording = () => { if (!notepadRecordBlocked) void recording.start(); };
  useEffect(() => {
    preparingInspirationRef.current = false;
    setPreparingInspiration(false); setUploadingMediaId(null); setCheckingFiles(false);
    checkingFilesCount.current = 0;
    return () => { composerEpoch.current += 1; fileOwnerEpoch.current += 1; uploadController.current?.abort(); };
  }, [memoryScope?.profileId]);
  /* The main screen and every page over it never scroll the document
     (founder, "no matter what"; Law 6; `lib/pin-document`). */
  useLayoutEffect(() => pinDocumentScroll(), []);
  const navigationInteraction = useRef(0);
  useEffect(() => {
    const interacted = () => { navigationInteraction.current += 1; };
    window.addEventListener('pointerdown', interacted, true);
    window.addEventListener('keydown', interacted, true);
    window.addEventListener('popstate', interacted);
    return () => {
      window.removeEventListener('pointerdown', interacted, true);
      window.removeEventListener('keydown', interacted, true);
      window.removeEventListener('popstate', interacted);
    };
  }, []);
  const [navigationProblem, setNavigationProblem] = useState<'retryable' | 'unavailable' | null>(null);
  /* Whether another layer (the notepad, review, an overlay) is up — set
     below once those states exist. The notice's Escape belongs to the
     topmost layer, so with another one up it is not the notice's. */
  const otherLayerOpenRef = useRef(false);
  useEffect(() => {
    if (!navigationProblem) return;
    const onKey = (event: KeyboardEvent) => {
      /* Not gated on `defaultPrevented`: the world's own key handler marks
         every Escape handled (so the browser does not also act on it), which
         left this listener deaf. The layer check below is the gate. */
      if (event.key !== 'Escape') return;
      if (otherLayerOpenRef.current || document.querySelector('.waka-corner[aria-expanded="true"]')) return;
      event.preventDefault();
      viewNavigationRef.current.write({ ...EMPTY_VIEW }, { replace: true });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigationProblem]);
  const [detachedInspiration, setDetachedInspiration] = useState<{ wall: string; ball: Ball; detail: InspirationDetail | null } | null>(null);
  const detachedRef = useRef(detachedInspiration); detachedRef.current = detachedInspiration;
  const linkedReflectionRef = useRef<{ panelId: string; open: boolean } | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [finishHomeTiming] = useState(() => startJourney('home_ready'));
  useEffect(() => {
    if (phase !== 'ready') return;
    const frame = requestAnimationFrame(() => finishHomeTiming());
    return () => cancelAnimationFrame(frame);
  }, [phase, finishHomeTiming]);
  /* Home stands: everything it can open is brought now, before anyone presses. */
  useEffect(() => (phase === 'loading' ? undefined : fetchLatePiecesWhenQuiet()), [phase]);

  /**
   * NOTHING BEHIND THIS WORLD BUT THE FIXTURE — see offlineHome().
   *
   * Set exactly once, from the archive fetch's own failure, and never unset:
   * a page that swapped a fixture out for real data underneath the reader
   * would be the merge this whole thing exists to forbid. Everything that can
   * write to a server reads it, and one quiet line says it out loud.
   */
  const [offline, setOffline] = useState(false);
  /**
   * STILLNESS, CHOSEN FROM INSIDE THE PAGE AND REMEMBERED.
   *
   * `prefers-reduced-motion` is honoured everywhere already, but a surface
   * whose sky drifts on its own owes a way to stop it that does not require
   * changing an operating-system setting first — and somebody who needs that
   * needs it every visit, so it persists. Declared here, above the sim effect,
   * because the loop reads it at construction.
   */
  const offlineRef = useRef(false);
  const [inspirations, setInspirations] = useState<Inspiration[] | null>(null);
  /**
   * HOW MANY MEMORIES THE WALK NEVER REACHED — the remainder, not the total.
   *
   * A total held here would go stale the moment anything is kept or let go,
   * because the field is edited in place by three handlers below and none of
   * them refetch. The remainder does not: it is a fact about the far end of
   * the archive, and keeping one more memory changes the near end. So the
   * count under the door is `inspirations.length + fieldBeyond`, and it stays
   * true through a capture, an edit and a removal without any of them
   * knowing this exists.
   */
  const [fieldBeyond, setFieldBeyond] = useState<number>(0);
  const [fieldLoading,setFieldLoading]=useState(false);
  const [fieldFailed,setFieldFailed]=useState(false);
  const retryFieldRef=useRef<((mode?: 'refresh') => void) | null>(null);
  const fieldLoadingRef=useRef(false);fieldLoadingRef.current=fieldLoading;
  /**
   * THE POUR READS THIS; THE POUR DOES NOT DEPEND ON IT.
   *
   * `inspirations` is a dependency of the frame loop's setup effect, so every
   * keep tore the whole world down and built it again: new Float32Arrays for
   * the starfield and the dust, every orb reconstructed, the canvas backing
   * store reallocated, the light re-eased from zero. That is the brightening
   * and the reshuffled stars the founder reported four times — and an earlier
   * session diagnosed the rebuild exactly, then guarded the canvas resize
   * instead of stopping the rebuild, writing in the comment there that it was
   * "not a fix for that symptom".
   *
   * It is a fix now, and at the cause: `simApi.born()` ALREADY puts the new
   * orb in the world the instant you keep, so the rebuild that follows is
   * pure waste — it reproduces a world that is already correct. The loop's
   * dependency becomes a signature that ignores memories this session has
   * already born, so keeping something no longer rebuilds anything, and a
   * real change to the archive (a reload, an agent's capture, a deletion)
   * still does.
   */
  const inspirationsRef = useRef<Inspiration[] | null>(null);
  inspirationsRef.current = inspirations;
  /** server ids of memories born in THIS session; the world already has them */
  const bornIdsRef = useRef<Set<string>>(new Set());
  /* `pour-signature.ts` holds the rule and the reason it exists: an archive
     that has not answered must not sign the same as one that answered empty,
     or a fresh account whose profiles land first gets a world it cannot
     touch. */
  const pourSig = useMemo(
    () => pourSignature(inspirations, bornIdsRef.current),
    [inspirations],
  );
  const [notes, setNotes] = useState<JarNote[] | null>(null);
  /**
   * THE SKY, IN THE CANON'S SENSE — layer 2. Each is an evidence-backed
   * pattern: `emerging` is still forming overhead, `active` is what
   * headquarters stands on, `retired` has sunk. Null until the answer is in.
   */
  const [signals, setSignals] = useState<Signal[] | null>(null);
  /** They could not be read: none drawn is not none there. */
  const [signalsFailed, setSignalsFailed] = useState(false);
  /**
   * WHICH PATTERNS REST ON WHICH MEMORY — built from the sky, consumed by the
   * field. A capture under the canon knows nothing about its own meaning, so
   * everything a ball shows beyond its words and its clock is read from here,
   * and a memory nothing cites shows none of it rather than a default.
   */
  const [citations, setCitations] = useState<Map<string, Evidence[]>>(new Map());
  /**
   * THE SKY AS THE FIELD READS IT — one value, and a ref beside it.
   *
   * The two halves are always read together (`skyOf` needs both), so they are
   * one object: paired here, they cannot be read one render apart. The map is
   * built once per change rather than once per pour, and it is deliberately
   * NOT called `signalById` — that name is taken a few hundred lines below by
   * the viewer's CAPTURES by id, and the pour used to declare a second one
   * shadowing it, which is a collision worth not renewing.
   *
   * The ref is the seam the pour reads through. The pour's dependency list is
   * `[inspirations, agents, walls, groupFieldTick]` and must stay that way —
   * one pour, never a second one — so it may not close over a value that
   * changes underneath it, in the same way `skyDeps` hands the sky engine
   * accessors onto refs rather than values that were true when the loop
   * started. What makes a late sky visible is the re-light effect below the
   * pour, not this ref: the ref only keeps the pour honest about reading the
   * sky AT THE MOMENT IT POURS.
   */
  /**
   * LAYER 4, WHERE YOU STAND — NOT A FOURTH REGION.
   *
   * The world draws three sections because the canon's first three are
   * places: memories below, statements above, and the sentence you are
   * standing in. Layer 4 is not a fourth place. A principle is what is left
   * of the top of mind once the weather has passed — the same material,
   * further along — so it belongs where the top of mind already is: one quiet
   * line under it, opened the way the sky is opened.
   *
   * This is what emptied the last entry out of the `≡` holding pen. Before
   * it, `/principles` was the only layer with no address in the world at all,
   * and the menu existed largely to carry it.
   */
  const [principleMemory, setPrincipleMemory] = useState<{ profileId: string | undefined; rows: ApiPrinciple[]; read: boolean }>({ profileId: undefined, rows: [], read: false });
  /* WHAT THEY HOLD, AND WHAT IS ASKED OF THEM, are read together and kept
     apart (founder, 2026-12-26, "Is this you?"): `principles` is what the
     person holds, as every reader below expects; a sentence still asked of
     them is in `askedPrinciples`, and only the creature's question shows it. */
  const principleRows = principleMemory.profileId === memoryProfileId ? principleMemory.rows : [];
  const principles = useMemo(() => heldPrinciples(principleRows), [principleRows]);
  const principlesNow = useRef(principles); principlesNow.current = principles;
  const reloadPrinciplesRef = useRef<(() => Promise<void>) | null>(null);
  const askedPrinciples = useMemo(() => principleRows.filter(row => row.proposed), [principleRows]);
  const principlesRead = principleMemory.profileId === memoryProfileId && principleMemory.read;
  const acceptPrinciples = useCallback((rows: ApiPrinciple[]) => {
    if (memoryScopeRef.current?.profileId === memoryProfileId) setPrincipleMemory({ profileId: memoryProfileId, rows, read: true });
  }, [memoryProfileId]);
  /**
   * LAYER FOUR BECOMES SOMETHING YOU CAN ANSWER, not only read.
   *
   * The world has shown principles since they existed — sorted by rank, with
   * `aspirational` marked — and offered NO verb on them. Declaring, correcting,
   * disputing, ordering and removing were all on the flat `/principles` screen,
   * which is five of the twelve verbs `one-product-one-system.md` counted as
   * missing here.
   *
   * They follow the grammar the layer below already uses: press the sentence
   * and its verbs open under it, exactly as pressing a pattern opens
   * `yes · partly · not true`. A person who has learned that a claim answers
   * back when you press it has already learned this.
   *
   * `pick` is which principle is open, `pDraft` is the words being typed —
   * always a CORRECTION to a sentence that already exists, since 2026-09-08
   * when the declare path went (a value is generated, never typed) — and
   * `pGoing` is the two-step on removal — a destructive word is never beside
   * its own yes, the same rule the settings sheet keeps four times over.
   */
  /* WHICH ONE IS OPEN IS THE ADDRESS (`/principles/:id`), so a save opened
     from it comes back to it open. */
  const pick = viewNavigation.view?.conversationId || viewNavigation.view?.sharePrinciple ? null : viewNavigation.view?.principleId ?? null;
  /* Which of them stand in the person's cohort (phase 5). Read again when a
     sentence or what it wins over changes: a rewrite takes it out. */
  const principleCohort = usePrincipleCohort(storageScope, useMemo(() => principles.map(row => `${row.id}:${row.statementRevision ?? ""}:${row.chosenOver ?? ""}`).join("|"), [principles]), pick !== null);
  /* `over`: what they say these words win over, typed by them or empty
     (principles-find-people, phase 4). Opened with their own earlier answer
     and never with anything WAKA wrote. */
  const [pDraft, setPDraft] = useState<{ id: string; text: string; over: string } | null>(null);
  const [pGoing, setPGoing] = useState<string | null>(null);
  /** Leaving words typed into a principle: asked first, as every edit is (`ReadingDetails`). */
  const [pLeaving, setPLeaving] = useState(false);
  /* Which principle is being asked "put this in your cohort?" (phase 5):
     the yes is asked in place, for that sentence, each time. */
  const [pPutting, setPPutting] = useState<string | null>(null);
  const openLineId = viewNavigation.view?.open === 'line' ? viewNavigation.view.line : null;
  useEffect(() => { setPDraft(null); setPGoing(null); setPPutting(null); setPLeaving(false); }, [memoryProfileId, pick, openLineId]);
  /** The way to somebody beside words of theirs over a principle, from the press on, and with what is given back. */
  const [pHelp, setPHelp] = useState<Readonly<Record<string, Help>>>({});
  const hearPrinciple = (id: string, ...words: string[]) => { const help = helpIn(...words); if (help) setPHelp(was => ({ ...was, [id]: orHeard(was[id] ?? null, help)! })); };
  /* WORDS LEFT UNSAVED IN ONE ARE IN ITS FIELD WHEN IT OPENS (2026-12-29).
     Signed out while writing, "what you were writing is still here" led back
     to the old sentence, with the words behind the page's menu. */
  const pickRow = pick ? principleRows.find((row) => row.id === pick) : undefined, pickRead = Boolean(pickRow);
  useEffect(() => {
    const left = pickRow && !standingAsAgent ? readTyped(storageScope, `principle:${pickRow.id}`) : null;
    if (pickRow && left?.text.trim() && left.text.trim() !== pickRow.statement) hearPrinciple(pickRow.id, left.text, left.over ?? ""), setPDraft({ id: pickRow.id, text: left.text, over: left.over ?? "" });
  }, [memoryProfileId, pick, pickRead]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * WHAT A PRINCIPLE GREW FROM — the one edge the world could not draw.
   *
   * `/graph` drew three columns: principles over the signals they grew from,
   * signals over the experiences that evidence them. The world already draws
   * the lower half — pressing a pattern opens its roots down to the memories
   * behind it — and it has never been able to draw the upper one. So the
   * whole reason a flat graph existed was ONE MISSING LINK, not a missing
   * picture.
   *
   * It is drawn the way this world draws everything else: one hop, asked for,
   * under the thing it is about. Not a second diagram — the world IS the
   * diagram, and a node-and-edge canvas inside it would be a picture of a
   * place you are standing in.
   *
   * `citedSignals` already arrives on every principle, so this needs no
   * request at all; the edge was in the payload the whole time.
   */
  const [pBusy, setPBusy] = useState(false);

  const sky = useMemo(
    () => ({
      citations,
      signals: new Map((signals ?? []).map((p) => [p.id, p] as const)),
      /**
       * THE LAYERS ABOVE THE SKY, as the patterns they stand on.
       *
       * The field's light says how much of this person a memory holds up, and
       * "how much" runs upward: a pattern (layer 2), what currently matters
       * (layer 3), what has been settled (layer 4). Both sets are derived
       * here, beside the sky they index into, so `skyOf` stays a pure lookup
       * and there is exactly one place either can go stale.
       *
       * Layer 3 is the board's entries and NOT the poster's lead alone: the
       * whole artifact is what currently matters, and a memory under its
       * second entry is holding up the same thing as one under its first.
       */
      posterSignalIds: new Set(
        (notes ?? []).flatMap((e) => e.citedSignals.map((c) => c.id)),
      ) as ReadonlySet<string>,
      principleSignalIds: new Set(
        principles.flatMap((p) => p.citedSignals.map((c) => c.id)),
      ) as ReadonlySet<string>,
    }),
    [citations, signals, notes, principles],
  );
  const skyRef = useRef(sky);
  skyRef.current = sky;
  /** LAYER 3 — the one artifact this profile stands on. Null before the first
      synthesis, which the layout says in words rather than leaving blank. */
  const [topOfMind, setTopOfMind] = useState<TopOfMind | null>(null);
  // Null is a confirmed empty reading only after an owned read completes.
  // Home/Capture can be ready before this independent request has finished.
  const [readingLoadPhase, setReadingLoadPhase] = useState<"loading" | "ready" | "failed">("loading");
  const retryReadingLoadRef = useRef<() => void>(() => {});
  const sourceProcessing = useInspirationProcessing(memoryScope);
  const inspirationSaveHandlers = useRef<Pick<Parameters<typeof useAuthoredSave>[0], 'onResolved' | 'onRemoved' | 'onEditRejected'> | null>(null);
  const inspirationSave = useAuthoredSave({ scope: memoryScope, operation: 'inspiration', enabled: phase === 'ready' && !offline && composerDraft.ready,
    onResolved: (...args) => { if (!inspirationSaveHandlers.current) throw new Error('Save view is not ready'); return inspirationSaveHandlers.current.onResolved(...args); },
    onRemoved: (...args) => { if (!inspirationSaveHandlers.current) throw new Error('Save view is not ready'); return inspirationSaveHandlers.current.onRemoved(...args); },
    onEditRejected: (...args) => { if (!inspirationSaveHandlers.current) throw new Error('Save view is not ready'); inspirationSaveHandlers.current.onEditRejected?.(...args); },
  });
  const sourceProcessingActiveRef = useRef(sourceProcessing.active);
  sourceProcessingActiveRef.current = sourceProcessing.active;
  const latestReadingRef = useRef<TopOfMind | null>(null);
  const readingMutationRef = useRef(0);
  const readingActionsPendingRef = useRef(0);
  const readingMountedRef = useRef(true);
  const readingNeedsLatestRef = useRef(false);
  const [readingCheckFailed, setReadingCheckFailed] = useState(false);
  const [readingChecking, setReadingChecking] = useState(false);
  const verifyReadingRef = useRef<(manual?: boolean) => void>(() => {});
  useEffect(() => {
    readingMountedRef.current = true;
    return () => { readingMountedRef.current = false; readingMutationRef.current += 1; };
  }, []);
  const askedFor = useRef(new WeakMap<TopOfMind, string>());
  const loadPersonalReading = useCallback(async (signal?: AbortSignal) => {
    const mutation = readingMutationRef.current;
    if (readingActionsPendingRef.current) throw new Error("Reading is being updated");
    const stands = standingId(storageScope?.profileId);
    const tom = await loadTopOfMind(storageScope?.profileId, signal);
    if (tom && stands) askedFor.current.set(tom, stands);
    if (!readingMountedRef.current || mutation !== readingMutationRef.current || readingActionsPendingRef.current) throw new Error("Reading request superseded");
    return tom;
  }, [storageScope?.profileId]);
  /** The newest reading as it was last heard, with what it lets stand in, and how often that was. */
  const homeHeard = useRef<{ answers: number; entries: readonly Entry[]; /** The line it was asked whether it still stands. */ asked?: string }>({ answers: 0, entries: [] });
  /** The earlier readings some of what stands is from, and how to read one of them again. */
  const olderReadings = useRef<{ ids: readonly string[]; turn: number; ask: (id: string, signal?: AbortSignal) => Promise<void> }>({ ids: [], turn: 0, ask: async () => undefined });
  /** When the person last changed the reading themselves: a new line that
      follows their own act is shown at once, never held (`useHeldReading`). */
  const readingOwnMoveAtRef = useRef(Number.NEGATIVE_INFINITY);
  const beginReadingMutation = useCallback(() => {
    readingMutationRef.current += 1;
    readingActionsPendingRef.current += 1;
    readingNeedsLatestRef.current = true;
    readingOwnMoveAtRef.current = Date.now();
    const since = sinceNow();
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      /* Heard after they pressed on, it is no move of theirs any more. */
      if (since.here()) readingOwnMoveAtRef.current = Date.now();
      readingActionsPendingRef.current -= 1;
      readingMutationRef.current += 1;
    };
  }, []);
  /** pattern id → what it rests on. Filled by the sky's background sweep;
      read by the orbit, which never fetches on tap. */
  const evidenceBySignalRef = useRef<Map<string, Evidence[]>>(new Map());
  const [reviewEvidenceBySignal,setReviewEvidenceBySignal]=useState<Map<string,ApiSignalReviewEvidence[]>>(new Map());
  const skyReadSequence = useRef(0);
  useEffect(() => () => { skyReadSequence.current += 1; }, []);

  /**
   * READING THE SKY — the one owner, so it can happen more than once.
   *
   * This was written inline inside the world-load effect, which closes `}, []`,
   * so it ran exactly once per page load and never again. That is the whole
   * shape of the freeze: signals are DERIVED BY A BACKGROUND JOB, so the
   * result of anything you keep is guaranteed to arrive after the page stopped
   * listening. An agent writing through its CLI all afternoon, or a memory
   * kept on your phone, reached the database and never the screen.
   *
   * It lives in a ref rather than a plain `useCallback` because the effect
   * that calls it must keep its empty dependency list — the first pour is a
   * mount concern and must not re-run — while this body is re-created on every
   * render like any closure. The ref is the seam between the two.
   *
   * A sequence owns each sweep. New reads, source retractions and unmounts
   * invalidate old responses so an earlier quote cannot return after deletion.
   */
  const readSkyRef = useRef<() => Promise<void>>(async () => {});
  const signalIndex = (rows:Signal[]) => {
    const index=new Map<string,Evidence[]>();
    for(const row of rows)for(const id of row.inspirationIds??[]){
      const list=index.get(id)??[];
      // Identity-only membership preserves field meaning without fabricating
      // a quote/reason or copying evidence into a lightweight read.
      list.push({signalId:row.id,inspirationId:id,preview:'',quote:null,quoteSource:null,reason:null,createdMs:0});
      index.set(id,list);
    }
    return index;
  };
  readSkyRef.current = async () => {
    const sequence=++skyReadSequence.current;
    const rows=await loadSignals(undefined,true,storageScope?.profileId);
    if(sequence!==skyReadSequence.current||offlineRef.current)return;
    evidenceBySignalRef.current=new Map();
    setReviewEvidenceBySignal(new Map());setProvenance(new Map());
    setSignals(rows);setSignalsFailed(false);setCitations(signalIndex(rows));
  };
  const evidenceLead=(notes??[]).find(row=>row.pinned)??notes?.[0];
  const evidenceIds=[...new Set(evidenceLead?.citedSignals.map(row=>row.id)??[])];
  const evidenceKey=JSON.stringify([evidenceLead?.id??null,evidenceIds]);
  useEffect(()=>{
    evidenceBySignalRef.current=new Map();setReviewEvidenceBySignal(new Map());setProvenance(new Map());
    if(signals)setCitations(signalIndex(signals));
    if(!evidenceIds.length||!signals||offlineRef.current)return;
    const sequence=skyReadSequence.current,controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),15000);
    const current=()=>!controller.signal.aborted&&sequence===skyReadSequence.current&&!offlineRef.current;
    void Promise.all(evidenceIds.map(id=>loadSignal(id,controller.signal).catch(()=>null))).then(details=>{
      if(!current())return;
      const index=signalIndex(signals??[]),bySignal=new Map<string,Evidence[]>(),reviews=new Map<string,ApiSignalReviewEvidence[]>();
      for(const detail of details){
        if(!detail)continue;
        bySignal.set(detail.id,detail.evidence);reviews.set(detail.id,detail.reviewEvidence??[]);
        for(const [id,rows] of index)index.set(id,rows.filter(row=>row.signalId!==detail.id));
        for(const evidence of detail.evidence){const rows=index.get(evidence.inspirationId)??[];rows.push(evidence);index.set(evidence.inspirationId,rows);}
      }
      evidenceBySignalRef.current=bySignal;setReviewEvidenceBySignal(reviews);setCitations(index);
      const provenance:Provenance=new Map();
      for(const rows of bySignal.values())for(const evidence of rows)if(!provenance.has(evidence.inspirationId))provenance.set(evidence.inspirationId,evidence.quote);
      setProvenance(provenance);
    }).finally(()=>window.clearTimeout(timer));
    return()=>{controller.abort();window.clearTimeout(timer);};
  },[evidenceKey,signals,topOfMind?.id,topOfMind?.generationRevision]);

  /* `wallSignalsRef` — room id → the statements hanging on its wall, with
     whose they were — is gone with rooms. */
  const [adopted, setAdopted] = useState<Adopted | null>(null);
  /** What the adopted ambition was built from: signal id → its quote. */
  const [provenance, setProvenance] = useState<Provenance>(new Map());
  /* `proposal` IS GONE, AND IT HAD ALREADY STOPPED BEING SET. It was the
     room's pending proposal — a whole ambition trying to replace the adopted
     one, and the only candidate that could actually BE adopted, which is why
     it carried the ids the adopt call needed. Its one writer was the dev
     fixture, writing `null`. Everything that read it fed
     `formingWords(…, proposalMs, …)`, which now receives `null` at both call
     sites; see `space/top-of-mind/board.ts` for why that parameter stays. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /* parked at now? then the date label and the return button say nothing */
  const [atNow, setAtNow] = useState(true);
  /**
   * WHEN YOU ARE PARKED, AS A FACT THE PAGE CAN PRINT.
   *
   * `atNow` is a boolean and could only ever say THAT you had wound back, so
   * the only way to say WHEN was to leave the whole rail lit — which is why
   * the founder kept seeing a line across the screen they had asked four
   * times to remove. One drag set `!atNow`, `--live` followed it, and the
   * hairline stayed drawn for the rest of the session: the only way back to
   * the rest state was to land a scrub within half a day of the present, on
   * a rail that is invisible unless you are touching it.
   *
   * A word can carry that fact. `null` is now; anything else is the millisecond
   * the wall is wound to, written once — when a date in the list is pressed.
   * It was written on scrub-end, because a number in state per pointer-move
   * is a re-render per pointer-move; a list has no such problem, and the
   * mid-scrub readout that existed to cover the gap is gone with the drag.
   */
  const [parkedAt, setParkedAt] = useState<number | null>(null);
  const parkedRef = useRef<number | null>(null);
  const [chrome, setChrome] = useState<WallChrome>({
    text: null,
    awayFrom: null,
    formingAlt: null,
    asOf: null,
    forming: null,
    empty: false,
    prevText: null,
  });
  /**
   * WHAT EACH WALL LAST SAID, so returning to one is not a re-reading of it.
   *
   * The poster lights words that are NEW and leaves the ones that carried over
   * already lit — that is the drift readout, and it is the right idea. It was
   * being asked the wrong question. `prevText` was whatever sentence had been
   * on screen a moment ago, which on a travel is A DIFFERENT WALL'S: walk from
   * your own wall to a room and none of the room's words match, so every one
   * of them arrives; walk back and every word of your own wall arrives again.
   * The founder, 2026-08-28: "dont make the text keep reloding evertime i go
   * to the wall."
   *
   * Compared against a different wall's sentence the reading was not merely
   * noisy, it was meaningless in both directions — a word two unrelated
   * ambitions happened to share would have read as "carried", which is a claim
   * about drift that nothing supports.
   *
   * Keyed by wall, the question is the one the readout was built to answer:
   * what is new since THIS wall last spoke. A wall you return to unchanged
   * carries every word and simply is what it was.
   */
  const posterSaidRef = useRef(new Map<string, string>());
  /** A requested activity line or a short confirmation/error from an action. */
  const [charSay, setCharSayNow] = useState("");
  const charSayRef = useRef(charSay); charSayRef.current = charSay;
  /** What the bubble says is of a save of theirs, over a line that is one press away. */
  const overLine = useRef(false);
  /** The saves "Saved" is about, until something answers them or they go on. */
  const savesAnswered = useRef<ReadonlySet<string> | null>(null);
  /** Counts the saves said, so each "Saved" has its own stay. What follows it is `lib/kept-lines`. */
  const [keptSaves, setKeptSaves] = useState(0);
  type CompanionPrompt = 'reading' | 'broadcast' | 'back' | KeptKey | 'asked' | 'visit' | 'review' | 'principles' | 'pair' | 'months' | 'home-screen' | 'notices' | 'film' | 'last-night' | 'refused' | /** What came for the first place while they read a question there, until they press on. */ 'came' | `line:${string}` | `near:${string}`;
  const promptScope = `${storageScope?.accountId ?? ''}:${spaceKey(atWall)}`;
  const promptScopeRef = useRef(promptScope); promptScopeRef.current = promptScope;
  /** What home holds while they are here, and for as long as a page of its own address stands in its place (`lib/home-visit`). */
  const homeVisit = useHomeVisit(promptScope);
  const promptChoiceRef = useVisitRef<{ scope: string; kind: CompanionPrompt }>(homeVisit, 'choice', () => ({ scope: promptScope, kind: 'reading' }));
  const [promptChoice, setPromptChoice] = useState(promptChoiceRef.current);
  /** How often they pressed on, and how often they saved: what may bring anything new to what they read (`lib/stay-on-line`). */
  const presses = useVisitRef(homeVisit, 'presses', () => 0), savesMade = useVisitRef(homeVisit, 'saves', () => 0), deletedHere = useRef(new Set<string>());
  /** The early guess, or a question, stands where the first line would. */
  const firstTaken = useRef(false);
  /**
   * ═══ NOTHING SPEAKS WHILE THE CREATURE IS CHANGING FORM ════════════════
   *
   * Founder, reporting this as a REGRESSION against a ruling they had
   * already given: "did I not tell you that when I'm switching between me
   * and my agent the speech bubble should be gone? Sometimes it's not gone.
   * So most times it works properly, but sometimes the speech bubble stays
   * on so maybe it's a bug."
   *
   * The ruling WAS implemented — see `turning` and `FORM_HUSH_MS`, which put
   * the top-of-mind bubble down for the length of the turn. What it could not
   * cover is the OTHER bubble: `charSay` is written from about twenty places,
   * most of them the tail of a promise, and a promise that was started on the
   * wall you just left lands on the wall you just arrived at. The turn is
   * 650ms; a fetch is longer than that about as often as it is shorter, which
   * is exactly "most times it works properly".
   *
   * SO THE SEAL IS ON THE WRITE, NOT ON THE RENDER. The obvious shape —
   * hiding the aside bubble while `turning` — is wrong in a way worth
   * recording: the stale sentence would still be in state, so it would pop
   * UP the moment the hush expired, which is the reported bug with an extra
   * 650ms of delay. A write that arrives during a turn is answering a
   * question asked on another wall, and the honest thing to do with it is
   * drop it.
   *
   * CLEARING IS ALWAYS ALLOWED. The seal exists to stop words appearing over
   * the back of a turning creature; silence is never the thing it is
   * protecting against, and `setCharSay('')` runs from the notepad, from
   * drafts and from the 4s whisper timer, none of which may be deferred.
   *
   * Every call site keeps writing through `setCharSay` and is unchanged —
   * the guard is the setter itself, because a rule that has to be repeated
   * at twenty call sites is a rule that will be missed at the twenty-first.
   */
  const speechSealed = useRef(false);
  const setCharSay = useCallback((next: string) => {
    if (next !== "" && speechSealed.current) return;
    setCharSayNow(next);
  }, []);
  /** What they must know and the bubble may not say any more: it stands on the bar until they press it. `about`: whose news it is. */
  const [barSays, setBarSays] = useState<{ about: string; words: string } | null>(null);
  const barDone = useCallback((about: string) => setBarSays(was => was?.about === about ? null : was), []);
  /** Taken at an act; what comes of it after a wait is said through this (`lib/since-press`). */
  const sinceNow = useCallback(() => sincePress(presses, setCharSay, (about, words) => setBarSays({ about, words })), [presses, setCharSay]);
  // The glow settles after a tap; the chosen invitation stays until the
  // next tap or navigation. Agent profiles never offer to save on their behalf.
  const [lit, setLit] = useState(false);
  /* ═══ WAKA FACES WHAT IT IS ATTENDING TO (2026-12-29) ═════════════════
     One look, for every reason there is one: a
     picture held over home, the rest of their inspirations while it goes
     through them, the star a yes went to. Else it faces you, so a head that
     turns back is WAKA having something to say. Never at words still being
     written: those it does not have. */
  const attention = useRef<{ held: { x: number; y: number } | null; to: 'inspirations' | null }>({ held: null, to: null });
  const attend = useCallback(() => {
    const sim = simApiRef.current, { held, to } = attention.current;
    if (!sim) return;
    const place = (what: string) => { const box = document.querySelector(what)?.getBoundingClientRect(); return box?.width ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null; };
    sim.look(held ?? (to === 'inspirations' ? place('.waka-home-bar-round') : null));
  }, []);
  /** A yes to "Is this you?" went to the star: it lights. What WAKA does with a yes is its own (`wakaFeels`). */
  const heardYes = useCallback(() => { setBeckonLit(b => ({ n: b.n + 1, at: Date.now(), to: 'star' })); }, []);
  /* A tap on the creature asks the bar to answer (`barBeckon` counts the
     taps); the bar lights only when what the creature then says is asking
     for a save, and only right then (`beckonLit`, when it was decided). */
  const [barBeckon, setBarBeckon] = useState(0);
  const [beckonLit, setBeckonLit] = useState<{ n: number; at: number; to: 'save' | 'chat' | 'star' }>({ n: 0, at: 0, to: 'save' });
  const litTimer = useRef<number | null>(null);
  /* ═══ THE BUBBLE IS A BREATH (design "WAKA dreamy pass", a) ═══════════
     A tap on the creature lets whatever bubble is showing (the reading, a
     line, the review's, the week's offer) dissolve back into it
     (`--dur-dissolve`, `.jar--dissolving`), and only then does the next
     line well up from the tail (`.jar--breath-a` / `-b`), whichever line it
     is. The breath is ONLY for what the person caused (a tap, an answer) and
     only for that one arrival: it comes off when its motion ends, so a line
     that arrives on its own later (the return to the reading, an overlay
     closing, a reading from the server) only clears into view. The two
     names let a quick second tap restart it without remounting anything.
     While a bubble dissolves it is inert. Where nothing can animate (reduced
     motion, or an engine without animations) nothing waits. */
  const [dissolving, setDissolving] = useState(false);
  const [breathing, setBreathing] = useState<'' | 'a' | 'b'>('');
  const breathCount = useRef(0);
  const breathTimer = useRef<number | null>(null);
  const dissolveTimer = useRef<number | null>(null);
  /** The well-up, for what the person just caused. */
  const breathe = useCallback(() => {
    breathCount.current += 1;
    setBreathing(breathCount.current % 2 ? 'a' : 'b');
    if (breathTimer.current !== null) window.clearTimeout(breathTimer.current);
    /* the longest part of it is the glow under the tail (`jar-bubble-bridge`);
       under reduced motion it is only the soft fade in */
    breathTimer.current = window.setTimeout(() => { breathTimer.current = null; setBreathing(''); },
      (prefersStillness() ? DUR.fade : DUR.bridge) + 120);
  }, []);
  /** The line a tap is dissolving toward, until it is said. */
  const pendingLine = useRef<CompanionPrompt | null>(null);
  /* STILL WHILE IT GOES: every bubble showing, and any that mounts during
     the dissolve, is made inert; only the ones this dissolve marked are made
     live again. A focused act that would go inert hands its focus to the
     creature, which is what was pressed. */
  const stilled = useRef<Set<HTMLElement>>(new Set());
  const stillWatch = useRef<MutationObserver | null>(null);
  const stillBubbles = useCallback((on: boolean) => {
    if (!on) {
      stillWatch.current?.disconnect();
      stillWatch.current = null;
      for (const bubble of stilled.current) bubble.removeAttribute('inert');
      stilled.current.clear();
      return;
    }
    const jar = document.querySelector<HTMLElement>('.jar');
    if (!jar) return;
    const mark = (bubble: HTMLElement) => {
      if (bubble.hasAttribute('inert')) return;
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && bubble.contains(focused)) {
        /* to the creature that was pressed; where its press is not drawn,
           to the world it stands in, never to <body> */
        const creature = jar.querySelector<HTMLElement>('.jar-char-press');
        if (creature) creature.focus({ preventScroll: true });
        else {
          if (!jar.hasAttribute('tabindex')) jar.setAttribute('tabindex', '-1');
          jar.focus({ preventScroll: true });
        }
      }
      bubble.setAttribute('inert', '');
      stilled.current.add(bubble);
    };
    jar.querySelectorAll<HTMLElement>('.jar-char-bubble').forEach(mark);
    if (typeof MutationObserver === 'function') {
      stillWatch.current?.disconnect();
      stillWatch.current = new MutationObserver(() => jar.querySelectorAll<HTMLElement>('.jar-char-bubble').forEach(mark));
      stillWatch.current.observe(jar, { childList: true, subtree: true });
    }
  }, []);
  /* A press on anything but the creature (the bar, a corner, a door) during
     the dissolve takes the bubble somewhere else: the line it was about to
     say is dropped. */
  const pressAway = useRef<((event: Event) => void) | null>(null);
  useEffect(() => () => {
    if (litTimer.current !== null) window.clearTimeout(litTimer.current);
    if (dissolveTimer.current !== null) window.clearTimeout(dissolveTimer.current);
    if (breathTimer.current !== null) window.clearTimeout(breathTimer.current);
    if (pressAway.current) {
      document.removeEventListener('pointerdown', pressAway.current, true);
      document.removeEventListener('keydown', pressAway.current, true);
    }
    stillWatch.current?.disconnect();
  }, []);
  /* A dissolve is the tap's, on this view: leaving it, or a review taking
     the bubble, cancels the line it was about to say. */
  const endDissolve = useCallback(() => {
    if (pressAway.current) {
      document.removeEventListener('pointerdown', pressAway.current, true);
      document.removeEventListener('keydown', pressAway.current, true);
      pressAway.current = null;
    }
    stillBubbles(false);
  }, [stillBubbles]);
  const cancelDissolve = useCallback(() => {
    if (dissolveTimer.current === null) return;
    window.clearTimeout(dissolveTimer.current);
    dissolveTimer.current = null;
    pendingLine.current = null;
    endDissolve();
    setDissolving(false);
  }, [endDissolve]);
  /** The loop's own flare, the one a canvas tap on the creature raises.
      Assigned inside the frame effect; the press button calls it. */
  const pressFlareRef = useRef<(() => void) | null>(null);
  /* WHETHER THE DOCK'S PLUS IS OPEN. A press on a place is navigation and
     lives in the address; a press on the plus is not going anywhere yet, so
     it stays here — putting it in the URL would make "I was about to make
     something" a page you could link to and come back to. */
  /** The picker the dock's making-slot opens while a note is being written. */
  /* The box's own measured height, kept across frames so the layout pass can
     place the box before it has re-measured it this frame. `MOUTH_H` is the
     first-paint fallback and nothing more. */
  const slotH = useRef(0);
  /* The panel and the selection are ONE state: opening is selecting, and
     closing — by Esc, by a tap on the dimmed field, by tapping the same orb
     again — releases. It lags `selectedId` at BOTH ends: it does not appear
     until its content is whole, and it stays mounted through its fade-out. */
  const [panel, setPanel] = useState<PanelData | null>(null);
  const panelNowRef = useRef<PanelData | null>(null);
  /** The panel's current read request (see `retryPanelDetail`). */
  const panelReadTokenRef = useRef(0);
  panelNowRef.current = panel;
  /**
   * A SAVE, BEING MADE INTO A CARD. (The top of mind was the other; it is home
   * itself now, taken as a picture: `picturing`, 2026-12-29.)
   *
   * Founder, 2026-10-15: "share an inspiration, share their current top of
   * mind or share their principle ... a preview, save it to share as an
   * image." Principles keep their own address (`/principles/:id/share`)
   * because a principle card has drafts and a set; this is one card
   * made in one sitting, so it opens over whatever was in front of you
   * and closes back to it.
   */
  /** Home has put its controls away and is a picture (`HomePicture`). */
  const [picturing, setPicturing] = useState(false);
  const [thingShare, setThingShare] = useState<ShareTarget | { kind: 'pair'; saves: [CloseSave, CloseSave] } | { kind: 'then'; of: string } | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  /* The sky's two discrete facts, pushed up from the loop: is the camera
     standing in it (the dial has no meaning among candidates), and which
     nebulae have been drawn together. */
  /** Whether the axis is offering the two ways to make another place. */
  /**
   * MAKING A NEW PLACE — asked in one sheet, from either door.
   *
   * The offer used to live only on the `+` at the end of the axis, and it
   * opened two more marks INTO the strip — so the one row that answers "where
   * am I and where else is there" grew two answers to a different question
   * while you were reading it. And the list under the wall name, which is the
   * other place a person goes looking for their walls, offered no way to make
   * one at all (founder, 2026-08-25: "give option to add new, and inside the
   * modal, decide if they want to add new room or add new agent").
   *
   * One sheet, two doors into it, and the choice is made inside it where
   * there is room to say what each thing IS.
   */
  /** Whether the top-left split button is listing the other walls. */
  /** Which pattern in the sky is being read. Its verdict row belongs to it. */
  /**
   * WHOSE GROUNDS ARE OPEN — and why the grounds are not simply always shown.
   *
   * A pattern being read used to print, all at once and all at rest: the
   * memories it was read from, the honest-empty line when it had none, who in
   * the room had answered it, the verbs to answer it yourself, and then the
   * receipt for the answer you just gave. Five things under one sentence.
   * "So confusing" was the founder's whole review of it, and they were right:
   * a claim about you buried under its own apparatus is not legible, it is
   * just dense.
   *
   * So the rule is ONE LINE AT A TIME (founder ruling, 2026-08-24): the ask
   * before you answer, the receipt after — and the grounds one tap away on
   * the same line, never stacked beneath it. This is the sky obeying the rule
   * the poster already obeys, where pressing the sentence is what asks it
   * where it came from.
   */
  /**
   * THE PROVENANCE OF ONE STATEMENT, IN A ROOM OF ITS OWN.
   *
   * Both entrances — "where from" under a signal in the sky, and "built from"
   * under the ambition at headquarters — used to render a list of pressable
   * rows in place, and pressing one flew the camera down into the field to
   * the memory. Two faults in one gesture. The travel was ruled out outright
   * (founder, 2026-08-25: "never move from sky to ground"): finding out where
   * a claim came from must not cost you the place you were reading it. And a
   * memory is longer than a row, so every ground arrived clipped with no way
   * to see the rest of it except by leaving.
   *
   * So: one object, two panes. Left is every ground this statement stands on,
   * each clamped to a few lines with the read span still lit. Right is the
   * one you pressed, whole. Nothing moves behind it.
   */
  const [prov, setProv] = useState<{ lead: string; rows: Evidence[]; reviewSignalIds?:string[] } | null>(null);
  const [provPick, setProvPick] = useState<string | null>(null);
  /** the chosen ground, fetched whole — `null` while it is on its way */
  const [provFull, setProvFull] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    if (!prov) { setProvPick(null); setProvFull(null); }
  }, [prov]);
  /**
   * WHAT YOU HAVE SAID ABOUT A PATTERN, THIS SESSION.
   *
   * The server keeps the feedback; this is only so the row can answer in the
   * same beat rather than sitting inert until a refetch. `gone` is a pattern
   * you let go — nothing is deleted: the star sinks to the retired layer, its
   * spot carries the receipt and the way back.
   */
  const [verdicts, setVerdicts] = useState<Map<string, "true" | "partly" | "not_true" | "gone">>(
    () => new Map(),
  );
  /** The board's own state: at rest, asked about, or being rewritten. */
  const [board, setBoard] = useState<{ step: "rest" | "asking" }>({ step: "rest" });
  const [boardToast, setBoardToast] = useState<string | null>(null);
  const readingRefresh = useTopOfMindRefresh({
    storageKey: profileStorageKey(storageScope, "readingRefresh"),
    onComplete: async (result, current) => {
      const fetched = await loadPersonalReading();
      if (!current()) return;
      const tom = acceptsReadingSnapshot(latestReadingRef.current, fetched, storageScope?.profileId) ? fetched : latestReadingRef.current;
      if (result.topOfMindId && (!tom || tom.version < result.version ||
        (tom.version === result.version && tom.id !== result.topOfMindId))) {
        throw new Error("The completed reading is not available yet");
      }
      absorbBoard(tom);
      setBoard({ step: "rest" });
      return tom && tom.version > result.version
        ? tom.entries.length === 0 ? "empty" : tom.reason === "no_change" ? "unchanged" : "changed"
        : result.outcome;
    },
  });
  // A scheduled automatic read must not hide recovery for withdrawn support.
  // Only an explicit press buys a manual read; active derivation stays separate.
  const scheduledReadingRecovery = topOfMind?.supportChanged === true && sourceProcessing.phase === 'waiting' &&
    sourceProcessing.status?.stage === 'reading' && !sourceProcessing.busy;
  const readingMessage: MessageKey | null = ((sourceProcessing.active && !scheduledReadingRecovery) || inspirationSave.phase !== 'idle') && !readingRefresh.busy ? null
    : !readingRefresh.busy && readingChecking ? "worldReadingChecking"
    : !readingRefresh.busy && readingCheckFailed ? "worldReadingCheckFailed"
    : topOfMind?.supportChanged &&
    ["idle", "changed", "unchanged", "empty"].includes(readingRefresh.phase)
    ? "worldReadingSupportChanged" : ({
    idle: null, starting: "worldReadRequesting", pending: "worldReadQueued", running: "worldReadingNow",
    waiting: "worldReadWaiting", delayed: "worldReadDelayed", error: "worldReadCheckFailed",
    failed: "worldReadFailed", unknown: "worldReadUnknown", changed: "worldReadUpdated",
    unchanged: "worldReadEmpty", empty: "worldReadEmpty",
  } as const)[readingRefresh.phase];

  /** The statement the poster is currently showing, as an entry we can act on. */
  /* "NOT QUITE" ON A READING (insight goal, phase 4). The answer goes in as
     "partly" with the person's words, which the server already turns into an
     immediate re-read that must honour them; home asks for the reading again
     until it changes, and says so if it takes long. */
  const [notQuite, setNotQuite] = useState<null | { entryId: string; /** The pattern said in the first line's place, not a line of a reading. */ signal?: true; old: string; phase: 'asking' | 'heard'; /** An early guess, answered when it may not stand any more. */ guess?: true; /** What WAKA said of this inspiration, not a line of the reading. */ save?: string; /** And said of it as the answer to this old question. */ asked?: string; /** Heard: their words, where the line was. */ closer?: string; /** It did not go: the words, given back. */ unsent?: string; /** Left half typed when the app was closed. */ typed?: string; /** They pressed for it, so the field is ready to write in. */ pressed?: true; /** What `typed-answers` keeps its words under, when it is not the line. */ about?: string }>(null);
  /** What was put right and is being thought over, each where its line stands (2026-12-31). `on`: the reading it was said of. */
  const [thinking, setThinking] = useState<readonly { asked: NonNullable<typeof notQuite>; old: string; slow?: true; on: { reading: string; said: boolean } | null }[]>([]), thinkingNow = useRef(thinking); thinkingNow.current = thinking;
  const thoughtOver = (words: string | undefined) => thinking.find(one => one.old === words);
  /** The same, of an early guess (`pollHunch`). */
  const [hunchStep, setHunchStep] = useState<null | { phase: 'asking' | 'thinking'; old: string; unsent?: string; /** What they said is closer. */ closer?: string; typed?: string; pressed?: true }>(null);
  /* THE LINES NEVER CHANGE UNDER YOUR EYES, AND A NEW ONE GLOWS ONCE (founder,
     2026-12-26, "a soft glow, once"; see `lib/held-lead.ts`). The whole
     reading is held, not its first line alone: the first line and the dots
     are always of ONE reading (2026-12-28, the third "1번이랑 2번 똑같은데"),
     for the whole visit (2026-12-30). Not quite, an edit, a save or a re-read
     the person asked for is their own move. A line's own page keeps the line it was
     opened on (`openedEntry`). */
  const leadAway = phase !== 'ready' || Boolean(viewNavigation.view && (viewNavigation.view.open || viewNavigation.view.conversationId
    || viewNavigation.view.compose || viewNavigation.view.inspirationId || viewNavigation.view.find || viewNavigation.view.principleId
    || viewNavigation.view.section !== 'top'));
  /** The patterns they said no to on this page: home says none of them again, not even until the reading is read again. */
  const [refusedHere, setRefusedHere] = useState(useVisitRef<{ profileId: string | undefined; words: readonly string[] }>(homeVisit, 'refused', () => ({ profileId: undefined, words: [] })).current);
  const refusedWords = refusedHere.profileId === storageScope?.profileId ? refusedHere.words : NONE_REFUSED;
  /* WHAT THEY FELT AT THE FIRST LINE (`components/LineReactions`). A no is not said again once
     home is left, and until then it can be taken back where it was pressed. */
  const refuseFelt = useCallback((words: string, no: boolean) => setRefusedHere(was => { const own = storageScope?.profileId, others = was.profileId === own ? was.words.filter(row => row !== words) : [];
    return no || others.length !== (was.profileId === own ? was.words.length : 0) ? { profileId: own, words: no ? [...others, words] : others } : was; }), [storageScope?.profileId]);
  /** What WAKA says it will do about the press just made, or that it did not arrive. */
  const [feltSays, setFeltSays] = useState<{ body: string; key: MessageKey } | null>(null);
  /** The same, of one they have pressed on from: the bar says it, and a press on that sends it once more. */
  const [feltGone, setFeltGone] = useState<{ profile: string | undefined; body: string; again: () => void } | null>(null);
  /* WHAT THEY FELT AT THE REST OF WHAT IT SAID, and what of it stands near (`lib/felt-near`): with the reading, or before there is one with the guess. */
  const [feltFirst, setFeltFirst] = useState<{ profileId: string; felt: ApiFelt | null } | null>(null);
  const feltOwner = atWall.kind === 'self' ? storageScope?.profileId ?? null : null;
  const feltHeard = topOfMind ? topOfMind.felt : feltFirst?.profileId === feltOwner ? feltFirst?.felt : null;
  const felt = useHeldFelt(feltHeard, feltOwner, { presses: presses.current, saves: savesMade.current, at: promptChoice.kind, visit: homeVisit });
  const feltHere = useFeltHere(storageScope?.profileId ?? null, notes, (body, stands, again) => { if (stands?.kind !== 'no') refuseFelt(body, false); setFeltSays({ body, key: 'feelFailed' }); setFeltGone({ profile: storageScope?.profileId, body, again: () => { setFeltGone(null); setFeltSays(was => was?.body === body ? null : was); again(); } }); }, /* As last heard, not as it stood: a No of before they took it back came up again at their next press. */ feltHeard?.told, homeVisit, storageScope);
  const feltHereRef = useRef(feltHere); feltHereRef.current = feltHere;
  /* A no they left with the page is not said again when they are back, as when a page stood over home. */
  const noesNow = useRef(NONE_REFUSED); noesNow.current = feltHere.noes.length ? [...new Set([...refusedWords, ...feltHere.noes])] : refusedWords;
  useEffect(() => () => { const kept = homeVisit.get('refused'); if (kept) kept.current = { profileId: storageScope?.profileId, words: noesNow.current }; }, [homeVisit, storageScope?.profileId]);
  const standingNotes = useMemo(() => withoutRefused(feltHere.entries(notes), refusedWords), [notes, refusedWords, feltHere]);
  /* THEY SAID, OR SAVED, THAT THEY DO NOT WANT TO LIVE (2026-12-29; `lib/still-days`): that day and the
     next, home asks for nothing, offers nothing and plays no game. No thought stands there, WAKA's or one they
     kept: it says that it is here, with the way to somebody under it (2026-12-30; a guess about songs had stood first).
     CALM: the newest they saved is hard, and no danger was said. Home opens the same way, without that way out, and
     a press of WAKA brings their thoughts for the rest of the day, until they save again (`lib/calm-passed`).
     Danger heard once home has stood ends what stands there at once; what is calm waits until they look away. */
  const { still: saysHere, held: stillHeld, more: mayAskForMore, hello: onlyGreets, calm: opensCalm, asks: stillAsks, unheard: stillUnknown } = useStillDays(atWall.kind === 'self' ? storageScope : null, homePlace(viewNavigation.view));
  /** Nothing that asks or offers is shown: it is so, or it is not known yet on this device. */
  const calmPassed = useVisitRef<number | null>(homeVisit, 'calm passed', () => null), [, setCalmPassed] = useState(0);
  if (opensCalm && !saysHere && calmPassed.current !== savesMade.current && calmIsPassed(storageScope)) calmPassed.current = savesMade.current;
  const calmNow = opensCalm && !saysHere && calmPassed.current !== savesMade.current;
  const stillDays = saysHere || stillHeld || calmNow;
  /* THE BAR'S FIELD WAITS THROUGH THOSE DAYS (2026-12-31), one rule for whatever would stand in it: an answer to something
     WAKA said, a line in their own words, what they typed where they were asked why not. The bar is the ordinary bar, the words stay on the
     device (`typed-answers`), and the bar offers them once the days are over, or once a press has passed a calm one. Until it
     is known whether these are such days, none opens either. Not theirs to somebody else: that it was not sent is said on any day. */
  const fieldWaits = stillDays;
  /** The press whose face WAKA is being; null once it is taken back or home goes quiet. */
  const pressedFace = useRef<{ at: number } | null>(null);
  /* A picture is of home as it stands: heard while one is made, it is put away. */
  /* Nor does WAKA go on acting out what they pressed a moment before. */
  useEffect(() => { if (stillDays) { setPicturing(false); setThingShare(open => open?.kind === 'then' ? null : open); pressedFace.current = null; simApiRef.current?.feel(null); } }, [stillDays]);
  /* It stands over their past thoughts, and goes with that page: a browser's Back had left it over home. */
  const overPast = viewNavigation.view?.open === 'past';
  useEffect(() => { if (!overPast) setThingShare(open => open?.kind === 'then' ? null : open); }, [overPast]);
  /* A question or a suggestion is never the first thing it says (`lib/home-lines`). */
  /* WHAT WAS TAKEN BACK ON ANOTHER DEVICE GOES FROM THIS ONE (2026-12-30). A newer reading that merely lacks a
     line says nothing of it. The line's own reading does: read again, it leaves out what they said no to, what
     rested on something deleted or now tender, and has their words where they put it right. Of the lines that stand
     in from elsewhere the newest answer is asked for one, the first (`standingId`): only that one, not named, is
     gone. It is not asked of a guess, nor answered beside a pinned line, with no line at all, or of their own words
     over a line, which give way there to a reading of the same saves, nor in another language than the reading.
     Not known, it stays. That something under a reading lost its support says which line only of that reading's own;
     of one that stands in, its saves are asked for (`goneThere`). */
  const [olderHeard, setOlderHeard] = useState<ReadonlyMap<string, readonly Entry[]>>(() => new Map());
  const saidOf = (row: Entry, reading: string | null): readonly Entry[] | null => row.from && atWall.kind === 'self' ? homeHeard.current.answers ? homeHeard.current.entries : null : reading === null || reading === topOfMind?.id ? notes : olderHeard.get(reading) ?? null;
  /** Among what the server says now, or `in` an answer of it. */
  const saidStill = (row: Entry, of: readonly Entry[] | null = notes) => (of ?? []).flatMap(one => [one, ...(one.also ?? []), ...(one.states ? [one.states] : [])]).some(one => ('body' in one ? one.body : one.text) === row.body);
  const inTheirWords = (row: Entry, reading: string | null): Entry | null => { const own = saidOf(row, reading);
    if (!own || row.from === 'nothing' || saidStill(row, own)) return null;
    const theirs = own.find(one => row.from ? false : one.id === row.id || one.old === row.body); if (theirs) return theirs;
    const also = own.flatMap(one => [...(one.also ?? []), ...(one.states ? [one.states] : [])]).find(one => one.old === row.body);
    return also ? { ...row, body: also.text, old: also.old } : null; };
  /** What they said is not quite right: gone from its place once the newest says it no more. */
  const putRight = useRef(new Set<string>());
  const [goneThere, setGoneThere] = useState<ReadonlySet<string>>(() => new Set());
  const restsOn = (row: Entry) => row.saveIds ?? (row.groundSaves ?? []).map(save => save.inspirationId);
  const answerKnows = (row: Entry) => !row.from || row.from !== 'guess' && !row.old && homeHeard.current.entries.length > 0 && row.id === homeHeard.current.asked && !homeHeard.current.entries.some(one => one.pinned)
    && sameLanguage(row.body, homeHeard.current.entries[0]!.body);
  /** A no given here and taken back, by its words, and when that had arrived. What home heard while it stood lacks the line because of it:
      the line stands until an answer asked for since has it again, and from then on it is as any other (2026-12-31). */
  const noGiven = useRef(new Set<string>()), noTaken = useRef(new Map<string, number | null>());
  const wasTakenBack = (row: Entry, own: readonly Entry[] | null) => { const at = noTaken.current.get(row.body);
    if (at && Date.now() - at > LANDING_MS && saidStill(row, own)) noTaken.current.delete(row.body);
    return noTaken.current.has(row.body); };
  /** They said no to it here or elsewhere, or what it rests on was changed or deleted; on a quiet day, whatever the server says no more. Held never beats these. A no pressed here stands to be taken back until they leave. */
  const lineTaken = (row: Entry, reading: string | null) => { if (row.from === 'nothing') return false;
    const own = saidOf(row, reading), noHere = wasTakenBack(row, own) || feltHere.of(row.body, row.reaction)?.kind === 'no';
    /* What is being thought over keeps its place until that is done. */
    return !thoughtOver(row.body) && (own !== null && answerKnows(row) && !noHere && !saidStill(row, own) && !inTheirWords(row, reading) || (saysHere || topOfMind?.supportChanged === true && !noHere && !row.from && (reading === null || reading === topOfMind.id)) && !saidStill(row) && !inTheirWords(row, reading)
      || putRight.current.has(row.body) && !row.old && !saidStill(row))
      || !row.pinned && !row.locked && !row.old && isTheSameSentence(row.body, refusedWords)
      || (deletedHere.current.size > 0 || goneThere.size > 0) && restsOn(row).some(id => deletedHere.current.has(id) || goneThere.has(id)) && !saidStill(row); };
  const { first: heldFirst, behind: linesBehind, allRead, of: linesOf, waits: readingWaits } = useHeldReading(standingNotes, { visit: homeVisit, reading: topOfMind?.id ?? null, heard: homeHeard.current.answers, right: inTheirWords, owner: promptScope, presses: presses.current, saves: savesMade.current, gone: lineTaken, taken: firstTaken.current, scope: atWall.kind === 'self' ? storageScope?.profileId ?? null : null, asked: readingRefresh.phase === 'changed',
    moving: notQuite !== null || thinking.length > 0 || readingRefresh.phase !== 'idle' || readingActionsPendingRef.current > 0, movedAt: readingOwnMoveAtRef.current });
  /* Asked when a newer reading comes and each time the newest is heard again, then in turn with the check of the one that is here (`verify`). */
  const olderIds = atWall.kind === 'self' ? [...new Set([heldFirst, ...linesBehind].flatMap(row => { const of = row && !row.from ? linesOf.get(row.id) : null; return row && of && of !== topOfMind?.id && !saidStill(row) ? [of] : []; }))] : [];
  const doubted = topOfMind?.supportChanged === true && atWall.kind === 'self' ? [...new Set([heldFirst, ...linesBehind].flatMap(row => row?.from && row.from !== 'nothing' && !saidStill(row) ? restsOn(row) : []))].join(' ') : '';
  useEffect(() => {
    if (!doubted || offlineRef.current) return undefined;
    let here = true;
    for (const id of doubted.split(' ')) void loadInspiration(id, storageScope?.profileId).catch(error => { if (here && error instanceof ApiError && error.status === 404) setGoneThere(was => new Set([...was, id])); });
    return () => { here = false; };
  }, [doubted, storageScope?.profileId]);
  const olderKey = olderIds.join(' '), heardTimes = homeHeard.current.answers;
  olderReadings.current.ids = olderIds;
  olderReadings.current.ask = async (id, signal) => { const heard = await loadTopOfMindVersion(id, storageScope?.profileId, signal);
    if (heard.id === id && olderReadings.current.ids.includes(id)) setOlderHeard(was => new Map([...was].filter(([one]) => olderReadings.current.ids.includes(one))).set(id, heard.entries)); };
  useEffect(() => {
    if (!olderKey || offlineRef.current) return undefined;
    const stop = new AbortController(); olderReadings.current.turn = 1;
    for (const id of olderKey.split(' ')) void olderReadings.current.ask(id, stop.signal).catch(() => { /* not known: what stands, stands */ });
    return () => stop.abort();
  }, [olderKey, heardTimes, storageScope?.profileId]);

  const auth = useOptionalAuth();
  const locale = normalizeSupportedLocale(auth?.profile?.preferredLocale);
  /* Nothing in the reading can be stated: said plainly, and with no page. */
  /* And while WAKA rests it is not reading, so it does not say it is. Only where nothing else is said. */
  const restsNow = useResting(atWall.kind === 'self' ? storageScope?.profileId ?? null : null) && !stillDays;
  const unread = useNeedsAiYes(); // nothing is being read before their yes
  const lead = useMemo(() => heldFirst?.from === 'nothing' ? { ...heldFirst, body: t(locale, restsNow ? 'wakaRests' : unread ? 'worldPersonalResting' : 'topOfMindNotYet') } : heldFirst, [heldFirst, locale, restsNow, unread]);
  /** The first line when it is something they can open, be asked about and remember. */
  const leadSaid = lead?.from === 'nothing' ? null : lead;

  /**
   * READ EVERYTHING AGAIN.
   *
   * Regeneration is the only verb that reaches all the way down: it rebuilds
   * the artifact from the signals as they now stand, so every "yes" and
   * "not true" said in the sky finally arrives somewhere visible. Without it
   * answering a pattern was a row in a table nobody would ever see again.
   *
   * The board is re-fetched rather than assumed — the server writes a new
   * VERSION, and guessing at its contents would be inventing the one thing
   * this page is not allowed to invent.
   */
  const rebuildBoard = useCallback(() => {
    setBoard({ step: "rest" });
    setBoardToast(null);
    void readingRefresh.start();
  }, [readingRefresh.start]);

  /* HOLDING WAS A PRESS AND IS NOT ONE NOW. `holdLead` lived here and set
     `pinned`, behind a verb the founder twice said they could not read — "i
     dont get what these 4 options mean (held up isnt even clickable)" — and
     then named the three that should be here without it: "let user either
     edit it or remove it and ask it to reread". The client
     (`holdTopOfMindEntry`), its endpoint and the board's reading of `pinned`
     are all untouched; what went is the control, because a callback with no
     caller is the unreachable shape this file keeps deleting elsewhere. */

  /**
   * NOT THIS ONE. Dismissing is not deleting: the canon keeps the entry and
   * marks it, so the board can be told it was wrong without losing the record
   * that it once said this. The next statement in the order takes the poster.
   */
  const dropLead = useCallback((entry: Entry) => {
    setNotes((prev) => (prev ? prev.filter((n) => n.id !== entry.id) : prev));
    setAdopted(null);
    /* WHAT WAS PUT DOWN CAN BE PICKED BACK UP. Dismissing is not deleting —
       the entry stays, marked — so saying "not this" about your own board must
       be undoable in the same breath, before the moment passes. Without it,
       one press on the least reversible word here was permanent. */
    setUndrop({ id: entry.id, body: entry.body });
    window.setTimeout(() => setUndrop((u) => (u?.id === entry.id ? null : u)), 9000);
    if (offlineRef.current) return;
    const finish = beginReadingMutation();
    dismissTopOfMindEntry(entry.id).catch(() => {
      finish();
      loadPersonalReading()
        .then((tom) => absorbBoard(tom))
        .catch(() => undefined);
    }).finally(finish);
  }, []);

  /** The statement just taken down, for as long as taking it back still makes
      sense as one gesture rather than as an archaeology. */
  const [undrop, setUndrop] = useState<{ id: string; body: string } | null>(null);
  const restoreLead = useCallback(() => {
    if (!undrop) return;
    const id = undrop.id;
    setUndrop(null);
    if (offlineRef.current) return;
    const finish = beginReadingMutation();
    restoreTopOfMindEntry(id)
      .then(() => { finish(); return loadPersonalReading(); })
      .then((tom) => absorbBoard(tom))
      .catch(() => undefined).finally(finish);
  }, [undrop]);
  /* ---- walls (v10): the columns either side of the owner's own ---- */
  /* `groups` and `groupRosterReady` are gone with the axis's right-hand
     side. The axis is agents, then you, and it stops there. */
  /* Layer 4's state is declared UP with the sky, because the field's light
     reads it: see `principles` there, and `carryOf` for why. Its surface —
     the quiet line under the top of mind — is far below. */
  /**
   * The agents: the columns to the LEFT. Mock until the endpoints land.
   * Null until the answer is in — the field is built from the owner's inspirations
   * AND the agents' kept memories together, and it is built once, whole.
   */
  const agents = useMemo<AgentBundle[]>(() => [], []);
  /** The axis of agent walls — identities only; memories load on approach. */
  /* `wokenGroups`, `groupFieldTick` and `failedGroups` are gone: the three
     pieces of state a room's asynchronous arrival needed — its words exist
     now, its ground just landed, its data could not be fetched. `setMembersRef`
     went with them in the same pass as the loop's group branches: it was a
     setter declared above the state it set, crossing a declaration-order
     boundary that only existed because a room's members were fetched far
     below and drawn by a frame loop installed far above. */
  /**
   * WHERE YOU ARE STANDING, KEPT OUTSIDE THE LOOP.
   *
   * The simulation is rebuilt whenever its inputs change, and the case that
   * made this necessary is worth keeping even though its cause is gone:
   * `groupFieldTick` fired exactly when a room's memories arrived, so the
   * data you travelled to fetch was itself what cancelled the journey — the
   * effect tore down mid-glide and the new one started at `col = 0`, walking
   * you home. First visits were the only ones affected, because a second
   * visit was served from cache and ticked nothing, which is why it read as
   * "some rooms never load" rather than as a travel bug. The agents' bundles
   * arrive the same way.
   *
   * A ref survives the rebuild, so the new loop starts where the old one was.
   */
  const atWallRef = useRef<Space>(atWall);
  atWallRef.current = atWall;
  /**
   * WHERE YOU WERE HEADING, IF THE REBUILD CAUGHT YOU MID-STRIDE.
   *
   * `atWallRef` only updates on ARRIVAL, so preserving it alone does not help
   * a glide that was cancelled before it landed — which is precisely the case,
   * since the fetch that causes the rebuild is the one travel itself started.
   * This is set the moment travel is committed and cleared when it lands, so a
   * loop rebuilt in between resumes at the destination.
   *
   * The glide is lost when that happens; arriving is not. Losing the animation
   * to an interruption is a cost worth paying, being walked back to your own
   * wall by the data you asked for is not.
   */
  const headingRef = useRef<number | null>(null);
  /**
   * WHAT A REBUILD OF THE LOOP MUST NOT FORGET.
   *
   * `headingRef` above is this idea applied to one field, and the comment on
   * it explains why it had to exist: the loop is rebuilt when a destination's
   * data arrives mid-crossing, and it used to resume at column zero. That
   * fixed WHERE the loop resumed. It did not fix the fact that everything
   * else about the crossing — the camera, whether a crossing was even running,
   * and the creature's whole pose — is declared inside the effect and so is
   * replaced by a fresh object on every rebuild.
   *
   * The visible cost, measured off a screen recording: travelling into a room
   * for the first time after a hard refresh, the companion rides out to its
   * full 190px lead, holds there while the fetch lands, and then teleports
   * 288px back to centre in a single frame as the rebuilt state takes over.
   * The ease that is supposed to bring it home moves 7.4% per frame and
   * cannot produce that jump; the creature was not eased, it was replaced.
   *
   * So the crossing and the creature are snapshotted on teardown and restored
   * on setup. Three things are deliberately NOT carried:
   *
   *   `gesture` — a pointer that was down before a rebuild is not down after
   *     one. Restoring it would strand the world mid-drag with no pointer.
   *   `pour` and `view.primed` — these are exactly what the dependency list
   *     exists to reset. A rebuild happens because there is new data, and new
   *     memories have to be allowed to arrive. Carrying them would trade this
   *     bug for a field that never shows what just loaded.
   *   `view.w/h/layout` — re-measured on setup, and must be: a rebuild can
   *     straddle a resize.
   */
  /* THE SHAPE IS `Carry`, IN `canvas/simulation.ts`, AND NOT A SECOND COPY OF
     IT HERE. It was spelled out inline on this line and built by hand in the
     loop's teardown — two spellings of one contract, and the loop is the end
     that knows what belongs in it. The ref stays here because it is what
     SURVIVES the loop: a rebuild reads it before the next run has anything. */
  const carryRef = useRef<Carry | null>(null);
  /** The camera is over a wall that has no dial: the dial fades, as in the sky. */
  const [dialAway, setDialAway] = useState(false);
  /**
   * WHETHER THE CAMERA IS STANDING IN THE GROUND.
   *
   * One discrete fact, pushed from the loop when it changes and never per
   * frame. It exists so the count of what you have kept can point DOWN from
   * headquarters and then get out of the way: a signpost to the room you are
   * already standing in is furniture, and this world has none.
   */
  const [inField, setInField] = useState(false);
  /** And whether it stands in the sky — where philosophies and values form. */
  const [inSky, setInSky] = useState(false);
  // Any of the sky in frame at all (see `setSkyInView`): what decides whether its rows are reachable.
  const [skyInView, setSkyInView] = useState(false);
  /** Drafts assembled here, in this session. They live nowhere else. */
  /* ---- the mouth: the one verb this world was missing ----
     At rest it is a phrase. Open, it is a plain field at the seam between
     headquarters and the field, so what you type sits just above where the
     orb it becomes will appear — the geography teaches itself in one beat and
     there is no tutorial anywhere. */
  /**
   * WORDS YOU TYPED SURVIVE THE TAB CLOSING.
   *
   * The archive kept an unfinished capture across reloads and this did not, so
   * a stray refresh threw away a sentence someone was in the middle of. In a
   * product whose whole promise is "I will hold this for you", losing what a
   * person is actively typing is the smallest and worst possible version of
   * breaking that promise.
   */
  /**
   * THE LONG NOTE IS THE WHOLE PAGE, AND THE WAY OUT IS A DRAFT (founder,
   * 2026-08-27, reversing the 2026-08-25 step-aside drawer). The drawer
   * could minimize to a lip so you could glance at the world mid-thought —
   * but a lip is a third state to learn, and the founder chose two honest
   * ones instead: writing, where the page IS the note, and away, where
   * "save as draft" has put the words somewhere safe and the resting mouth
   * says so. Glancing at the world is now save-as-draft + one press back,
   * and nothing is ever half-hidden behind a strip of itself.
   */
  const draft = composerDraft.draft.text, setDraft = composerDraft.setText;
  const inputMedia = useMemo(() => inspirationInputMedia(draft, composerDraft.draft.media), [draft, composerDraft.draft.media]);
  /* ═══ WHAT THE BAR NEEDS TO KNOW ABOUT A NOTE BEING WRITTEN ════════════
     Three facts, derived HERE rather than in the dock's own markup, because
     they are facts about the draft and the draft lives here. The dock is a
     thousand lines down the file and two of these are the same conditions
     the composer's submit already guards on — computing them twice, in two
     places, is how a Save that is enabled and a `keepIt` that returns on its
     first line end up disagreeing. */
  /** Whether there is anything to keep at all. The composer's own `empty`,
      which also counted a pending link; a link typed into the words is
      already in `draft`, and `linkText` is only ever set while the restored
      link field is open. */
  const composerHasWords = Boolean(writing(draft) || inputMedia.length || (composerDraft.draft.linkText ?? '').trim());
  /* Words are being written: what a save must know first is asked now, not at the press. */
  const prepareSave = inspirationSave.prepare;
  useEffect(() => { if (composerHasWords && phase === 'ready' && !offline) prepareSave(); }, [composerHasWords, phase, offline, prepareSave]);
  /* the words where a callback can reach them without re-binding per keystroke */
  const draftRef = useRef("");
  draftRef.current = draft;
  /* where the pen last was, written on every keystroke — see the boundary
     effect beside the focus effect for why the field needs to be told */
  const mouthCaretRef = useRef(0);
  /* an unfinished sentence found on arrival opens the mouth holding it, rather
     than sitting invisible behind a phrase that says nothing about it */
  /**
   * WHERE THE MEMORY BEING WRITTEN IS HEADED — and it is where the LAST one
   * went, not where the first one did.
   *
   * Founder, 2026-09-08: "let's say if I captured inspiration and decided
   * that I wanted to make it public once, then keep the past, keep the last
   * selection. Don't default to private."
   *
   * WHAT THIS REPLACES, AND WHY IT WAS WRONG. The rule was "private unless
   * said otherwise, and reset after every keep so a one-off never becomes a
   * standing setting". It reads as caution and behaves as amnesia: a person
   * who works in the open re-answers the same question on every capture, and
   * a question re-answered identically forty times is one the product should
   * have learned. The reset was defending against a public choice LEAKING
   * into a later private one — but nothing here is silent. The row renders
   * which of the two stands, on every open, before anything is written; the
   * state is on screen, so remembering it is not a secret being kept.
   *
   * FIRST EVER CAPTURE IS STILL PRIVATE. `false` is what a browser with
   * nothing stored reads as, so the default only stops applying once the
   * person has actually said `public` — which is what "keep the last
   * selection" means. Private mode, or storage that throws, falls back to the
   * same private default rather than to whatever the tab happened to hold.
   */
  /* ═══ A KEPT THING IS NOT PUBLISHED FROM THE COMPOSER ══════════════
     Founder: "everything regarding public and private should also not be a
     thing in this new experience."

     AND IT HAD ALREADY STOPPED WORKING, which is why this is a deletion
     rather than a decision. `keepPublic` was handed to the composer as
     `public` and `setKeepPublic` as `onVisibility`, and
     `InspirationComposer` declares both props and READS NEITHER. So the
     setter had no caller anywhere in the product and the value was frozen
     at whatever a legacy storage key held — the same shape as the `onPast`
     prop that file's own header records. A control nobody can reach,
     deciding something on every save. */
  const [mouthOpen, setMouthOpen] = useState(() => readProfileText(memoryScope, "draft") !== "");
  /* The attachment drawer's disclosure. Open on arrival of a file — you just
     dropped it and the one thing you want is to see that it landed — and
     collapsible from there, which is the only state the pattern's count
     badge is for. */
  const [drawerOpen, setDrawerOpen] = useState(true);


  /**
   * THE CLAIM THE COMPANION IS HOLDING.
   *
   * Founder: claims belong on the top of mind, shown as the agent asking you
   * to confirm — "I want the top of mind to be where the user always starts
   * their journey." So there is no claims page to visit: the one thing WAKA
   * needs from a person and cannot do alone is asked where the person already
   * is, by the thing that did the reading.
   *
   * ONE AT A TIME. The queue is fetched a page deep so answering can advance
   * without a round trip, but only the head of it is ever on screen — the
   * founder's own rule for this surface is one line at a time, and a list of
   * claims under the character would be the dense version of exactly the
   * thing that ruling removed.
   */
  /* Whose wall a verdict is being given on, read at the moment of the press
     rather than closed over — `sayVerdict` is built once and the wall moves
     under it. */
  const answeringAsRef = useRef<string | undefined>(undefined);
  const refusedOwnerRef = useRef(storageScope?.profileId); refusedOwnerRef.current = storageScope?.profileId;
  /** A no takes these words off home at the press; a yes, or a no that did not go, gives them back. */
  const refuseHere = useCallback((words: string, no: boolean) => { const profileId = refusedOwnerRef.current;
    if (no) readingOwnMoveAtRef.current = Date.now();
    setRefusedHere(was => { const others = was.profileId === profileId ? was.words.filter(row => row !== words) : [];
      return no ? { profileId, words: [...others, words] } : others.length === was.words.length ? was : { profileId, words: others }; }); }, []);
  const [reviewLoadFailed,setReviewLoadFailed]=useState(false);
  const [claimsWaiting, setClaimQueue] = useState<ApiClaim[]>([]);
  const [heardHunch, setHunch] = useState<ApiHunch | null>(null);
  /* Which of the guesses that still hold is said (`guess-turns`). One they said no to is not said again, and the next one takes its place. */
  /** The guess that came by itself in place of "Saved" (`savesAnswered`), and the press it stands until. */
  const [guessAnswers, setGuessAnswers] = useState<{ id: string; presses: number } | null>(null);
  const hunch = useGuess(heardHunch, { answers: guessAnswers?.presses === presses.current ? guessAnswers.id : null, visit: homeVisit, scope: storageScope?.profileId ?? null, presses: presses.current, busy: hunchStep !== null, refused: refusedWords, feltAt: row => feltHere.of(row.body, row.reaction) });
  /** The first ask for a hunch has answered (or failed): until then the day
      one ask does not stand in a place a hunch may be about to take. */
  const [hunchAsked, setHunchAsked] = useState(false);
  /* What home says as their top of mind is not also asked about behind it: the same sentence twice, one of them
     doubted. Any of its lines, and by its words: a line can say a pattern without being it. Nor what stood first
     earlier today, when an answer of theirs brought a new line in its place. */
  const claimQueue = useMemo(() => { if (atWall.kind !== 'self') return claimsWaiting;
    /* Nor, before there is one, what the guess says, or what they have just said no to there (2026-12-30). */
    if (!lead) { const spent = (words: string) => Number(hadItsDays(stoodHere(storageScope?.profileId ?? null, openingDay())(words)));
      /* One that has stood first for its days lets the next one waiting have the place. */
      return claimsWaiting.filter(claim => !isTheSameSentence(claim.statement, hunch ? [hunch.body, ...refusedWords] : refusedWords)).sort((a, b) => spent(a.statement) - spent(b.statement)); }
    const said = [...[lead, ...linesBehind].flatMap(row => row.old ? [row.body, row.old] : [row.body]), ...(topOfMind?.asked ? [topOfMind.asked.closer ?? topOfMind.asked.sentence] : [])];
    const stood = stoodToday(storageScope?.profileId ?? '');
    return claimsWaiting.filter(claim => claim.id !== lead.id && !stood(claim.statement) && !isTheSameSentence(claim.statement, said)); }, [claimsWaiting, lead, linesBehind, atWall.kind, storageScope?.profileId, topOfMind?.asked, hunch, refusedWords]);
  const claimQueueRef = useRef(claimQueue); claimQueueRef.current = claimQueue;
  /**
   * WHAT A COLLECTOR PICKED FROM YOUR DAY, WAITING TO BE KEPT OR LET GO.
   *
   * Founder, 2026-10-15: claims "change depending on where it came from".
   * A reading WAKA made of you asks "still true?"; a sentence of your own
   * that a collector picked asks "keep this?", and a no asks why. Both stand
   * in the one slot, one at a time, and these go first: a candidate's words
   * are deleted after a week unchosen, and a reading has no clock.
   */
  const [harvestQueue, setHarvestQueue] = useState<ApiHarvestCandidate[]>([]);
  /* ═══ REVIEW IS SOMETHING YOU STEP INTO ═══════════════════════════════════
     Founder, 2026-10-15: "the entry point into the card swipe left and right
     should be the agent should say 'there are x things to review!' and the
     CTA becomes 'Dive into review' or sth like this, which makes the card
     swipe be the main action of the page." So the cards are not lying on the
     home screen waiting to be noticed. SINCE 2026-12-28 the card is what the
     creature's own dot says (`asksHere`), and this is the sitting an old claims
     link opens, or a "why not". While `reviewing`, the cards are the page —
     the top-of-mind bubble steps aside — and the mode ends when the queue
     runs out or on Esc. */
  const [reviewing, setReviewing] = useState(false);
  const reviewingRef = useRef(false);
  reviewingRef.current = reviewing;
  otherLayerOpenRef.current = mouthOpen || reviewing || panelOpen || Boolean(viewNavigation.view?.open);
  /** A candidate that was swiped away and is being asked "why not". */
  const [harvestWhy, setHarvestWhy] = useState<{ candidate: ApiHarvestCandidate; busy: boolean; failed: boolean } | null>(null);
  /** What the invitation counts: your agent's picks and WAKA's readings, both swiped the same way. */
  const toReview = harvestQueue.length + claimQueue.length;
  /* LEAVING A SITTING UNANSWERED: "Later", a press of the creature, Escape,
     the platform's back. Nothing is sent, so the card on screen stays due
     and comes back in a later sitting; it is never a Not really or a Yes.
     The creature takes its glasses off as it goes (`think(false)` in the
     world: they lift and fade from wherever they are, then a blink). */
  /** They put a question off: none is asked first again on this visit (2026-12-30). "Later" had brought the next one up at once. */
  const [putOffHere, setPutOffHere] = useState(false);
  const leaveReview = useCallback(() => { setReviewing(false); }, []);
  /* THE SITTING ENDS WHEN THERE IS NOTHING LEFT TO ASK — after the last
     card's own goodbye (`worldSittingYes`, `worldSittingNo`), not on top of a "why not" the
     person is still answering. */
  useEffect(() => { if (reviewing && toReview === 0 && !harvestWhy) setReviewing(false); }, [reviewing, toReview, harvestWhy]);
  /* ═══ /?open=claims IS REVIEW NOW ═══════════════════════════════════════
     The claims page was the queue's own room until 2026-10-15, when review
     became something you step into from home ("Dive into review") and the
     same claims are answered there, one card at a time. Nothing in the
     product linked to the old page after that — the menu passes no items —
     so it was reachable only by an address somebody had saved, and it had
     no bar of its own: a page with no way back. An old link now lands where
     its claims actually are.

     THREE CASES, AND THE REQUEST NEVER OUTLIVES ITS ANSWER. Claims already
     waiting: review opens now. The queue still loading: the request waits
     for THAT load to settle and is spent either way — so a queue that turns
     up later, from some other load, never pops review open unasked. The
     queue loaded and empty: home is the honest answer, and nothing waits.
     Only `open` is dropped from the address; the wall you are standing on
     (yours or your agent's) is kept. */
  const [queueLoaded, setQueueLoaded] = useState(false);
  const queueLoadRef = useRef(0);
  const canOfferReview = queueLoaded && !offline && toReview > 0 && !stillDays;
  /* A QUEUE THAT DID NOT LOAD SHOWS NOTHING, as an empty one does: the
     Actions menu's "Couldn't load reviews · Retry" row went with the menu.
     The next tap on the creature asks for it again, quietly (see
     `creatureSpeaks`), so a queue that comes back is asked about then. */
  const reviewRetry = reviewLoadFailed && !offline && atWall.kind === 'self';
  /* NO "YOU HAVE N SAVED" LINE (founder, 2026-11-26, from the simplicity
     audit): the handle and a reading's "From n inspirations" already open
     the list, so a third way in was one too many. */
  /* NO LINE ASKS ABOUT PRINCIPLES THAT DO NOT EXIST (journeys audit, item
     9): "Which principles are guiding you lately?" with none held was a
     question the person could only answer by feeling behind. */
  const holdsPrinciples = principles.length > 0;
  const holdsPrinciplesRef = useRef(holdsPrinciples); holdsPrinciplesRef.current = holdsPrinciples;
  /* ONE OF THEIRS, NOT A QUESTION ABOUT THEM (founder, 2026-12-28, "사용자에게
     떠넘기기보단"): the line asked "Which principles are you choosing by
     lately?" and left the person to go and look. It says one they hold, in
     their words, a different one each day; the star is where the rest are. */
  /** "Is this you?", when one is waiting to be asked on this visit. */
  useSyncExternalStore(subscribePrincipleVisit, principleVisitVersion);
  const askingProfileId = atWall.kind === 'self' ? storageScope?.profileId : undefined;
  /* WHATEVER HAS STOOD ON A DOT STANDS UNTIL THEY PRESS (founder, 2026-12-30; `lib/stay-on-line`). */
  const stays = useStays(promptScope, stillDays || atWall.kind === 'agent', homeVisit);
  const principleNow = phase === 'ready' && askingProfileId && askingProfileId === memoryProfileId && !offline && !stillDays
    ? principleQuestion(askedPrinciples, askingProfileId) : null;
  const askedPrinciple = stays.one('asked', principleNow, principleNow?.id ?? '');
  /* NEVER THE WORDS ALREADY STANDING (founder, 2026-12-28: "두번째로 가다가
     1번으로 돌아가 둘이 같은거라서"). A principle that says what the first line
     says is passed over; with no other, there is no second line and no dot. */
  /* Nor one that conflicts with another of theirs (2026-12-29): alone it read as settled. */
  const principlesFelt = usePrinciplesAsFelt(useMemo(() => principles.filter(row => row.state !== 'contested'), [principles]), felt.told);
  const besidePrinciple = [lead?.body, hunch?.body, ...linesBehind.map(row => row.body),
    /* and the one they just said yes to, whose own dot stands until they go on */
    askedPrinciple?.statement, ...refusedWords, ...askedPrinciples.map(row => row.statement), ...(lead ? [] : claimQueue.map(claim => claim.statement))];
  const principleOfDay = otherWords(principlesFelt.near, besidePrinciple) ?? otherWords(principlesFelt.rest, besidePrinciple);
  /* One they gave a no to is not held past it. */
  const principleStood = useRef<string | null>(null);
  const todaysPrinciple = stays.one('principles', principleOfDay ?? null, principleOfDay?.id ?? '', principleStood.current !== null && isTheSameSentence(principleStood.current, refusedWords));
  principleStood.current = todaysPrinciple?.statement ?? null;
  const ownPrinciple = todaysPrinciple?.statement ?? '';
  const atNowView = !viewNavigation.view?.open && !viewNavigation.view?.conversationId &&
    !viewNavigation.view?.compose && !viewNavigation.view?.sharePrinciple && !viewNavigation.view?.principleId;
  /* A DOT IS SOMETHING IT HAS TO SAY (founder, 2026-12-28: "1번이랑 2번
     똑같은데? 심지어 2로 넘어가려다 1로 돌아와"). The second line said what
     had been saved that day, and with nothing new it fell back to the first,
     which welled up again as if it were another. What was saved today is no
     thought, question or next step (Law 12), so that line is gone. */
  /* THE LAST OF THEM IS A PAIR TO FIND, WHEN THERE IS ONE (founder,
     2026-12-28; `components/PairToFind`): one a day, on their own wall, and
     its dot goes while anything else is being said. */
  const { game: pairNow, pick: pickPair, gone: pairGone } = usePairToFind(storageScope,
    phase === 'ready' && atWall.kind === 'self' && !offline && !stillDays && !charSay && !reviewing && atNowView && (inspirations?.length ?? 0) > 2, atNowView || Boolean(viewNavigation.view?.note || viewNavigation.view?.line));
  /* Another pair, or none, can mean that one of these three was deleted on another device: then its words go. */
  const pairStood = useRef<typeof pairNow>(null), [deletedElsewhere, setDeletedElsewhere] = useState<string | null>(null), pairOf = pairStood.current?.pair;
  const pairGame = stays.one('pair', stillDays || atWall.kind !== 'self' ? null : pairNow, pairNow?.pair.own.id ?? '', deletedElsewhere !== null && pairOf?.own.id === deletedElsewhere);
  pairStood.current = pairGame;
  const pairUnsure = pairGame && pairGame.pair.own.id !== pairNow?.pair.own.id ? [pairGame.pair.own.id, pairGame.pair.pair.save.id, pairGame.pair.other.id].join(' ') : '';
  useEffect(() => {
    if (!pairUnsure || offlineRef.current) return undefined;
    let here = true; const ids = pairUnsure.split(' ');
    void Promise.all(ids.map(id => loadInspiration(id, storageScope?.profileId).then(() => false, error => error instanceof ApiError && error.status === 404)))
      .then(missing => { if (here && missing.some(Boolean)) setDeletedElsewhere(ids[0]!); });
    return () => { here = false; };
  }, [pairUnsure, heardTimes, storageScope?.profileId]);
  const pairAsks = Boolean(pairGame), pairPicked = Boolean(pairGame?.picked);
  /* A SAVE THE SERVER WOULD NOT TAKE IS THE ONE THING IT SAYS (founder,
     2026-12-28: "저장하지 못한 게 있다는 문구랑 열기 버튼의 위치가 별로야"). It was a line
     and a button afloat over the bar while the bubble said something else. It
     has nothing beside it and no dot, and stands until it is opened; whatever
     answers a save just made is said first. One that comes back while they read
     is one more dot, and stands alone from their next press (2026-12-30). */
  const outbox = useSaveOutbox(storageScope);
  const refusedSave = atWall.kind === 'self' ? outbox.refused : null;
  /* SO IS AN EDIT THAT WILL NOT GO BY ITSELF (2026-12-29): changed on another
     device too, or refused. It was dropped from what waits with no word, and
     signing out deleted it. It is opened where it is, with both versions in it. */
  const editToSee = useEditToLookAt(storageScope?.accountId);
  const refused = refusedSave ?? (atWall.kind === 'self' && editToSee ? `edit:${editToSee.id}` : null);
  /* IT THINKS AGAIN BEHIND WHAT ELSE THERE IS (2026-12-30). Once what is closer has gone, there is
     nothing more to ask of them: every dot is back and a press goes on. The sentence that comes takes
     the place the thinking has; what they are reading by then stays. */
  const rethought = hunchStep?.phase === 'thinking' ? hunchStep.old : null;
  const correcting = notQuite !== null || rethought === null && hunchStep !== null;
  /** What they are at the place of: the line behind the first one, or the first. */
  const placeOf = (words: string): CompanionPrompt => { const row = linesBehind.find(one => one.body === words); return row ? `line:${row.id}` : 'reading'; }, placeOfRef = useRef(placeOf); placeOfRef.current = placeOf;
  /** In the first place: the first line, or one that stands nowhere by itself. */
  const firstThinks = thinking.find(one => one.old === lead?.body) ?? thinking.find(one => placeOf(one.old) === 'reading');
  /* Theirs just now, or there as home opens: said at once. */
  const wroteJustNow = useRef(false); if (mouthOpen) wroteJustNow.current = true;
  const refusedAt = useRef({ which: refused, presses: -1 });
  if (refusedAt.current.which !== refused) refusedAt.current = { which: refused, presses: wroteJustNow.current ? -1 : presses.current };
  const refusedAlone = refused !== null && refusedAt.current.presses !== presses.current;
  /* ═══ WHAT WAKA SAID OF THE NEWEST SAVE IS A LINE OF ITS OWN (founder law:
     the world never moves unless the person moved it; found by walking a first
     day, 2026-12-28) ═══ It was a whisper, and a timer took it away while it
     was being read: an older guess came back, then a newer one, with no press.
     It is a line, and stands until they press on, save again or leave home; a
     page or a chat opened from it comes back to it. Its dot is the one BEHIND
     their top of mind (founder, 2026-12-29; it was the first): it is what is
     on screen because they just saved, not because it comes first. What lands
     meanwhile is a dot behind that. The same words twice are one dot. */
  const keptOwner = memoryScope ? `${memoryScope.accountId}:${memoryScope.profileId}` : null;
  const kept = useKeptLines({ visit: homeVisit, owner: keptOwner, profileId: memoryScope?.profileId ?? null, online: !offline && atWall.kind === 'self',
    saying: () => charSayRef.current === t(localeRef.current, 'worldBubbleKept'), silent: saysHere, theirs: atWall.kind === 'self' });
  const keptRef = useRef(kept); keptRef.current = kept;
  /** A save is their own move: what home says is as it is now. */
  /** Taken at the press that saves (`lib/since-press`). */
  const saveSince = useRef<SincePress | null>(null);
  const savedHere = useRef(() => {}); savedHere.current = () => { savesMade.current += 1; setStoodFirst(null); beginAnew(storageScope); stays.anew(); openAnew(); };
  const opened = useVisitRef(homeVisit, 'opened', () => ({ done: false, from: 0 })), [openings, setOpenings] = useState(0);
  const openAnew = () => { opened.current = { done: false, from: presses.current }; setOpenings(count => count + 1); }, openAnewRef = useRef(openAnew); openAnewRef.current = openAnew;
  /* ═══ A QUESTION THEY ARE READING STAYS UNTIL THEY PRESS (2026-12-31) ═══ "Screenshots, or things you wrote?" stood
     with its three answers, and a guess took its place seconds later, faces and all, under the finger on its way there.
     Whatever stands in the first place with something to press under it is held here once it has been there to read: what comes
     for that place waits on one dot behind it (`came`), whether a guess, a reading, a pattern, a principle or a visit. */
  const [stoodFirst, setStoodFirst] = useState<{ at: number; what: 'asked' | 'door' | 'claim' | 'line' | 'import' | 'said' } | null>(null);
  const { seen: seenKept, passDay: passKeptDay } = kept;
  const keptStands = useMemo(() => atWall.kind === 'self' ? kept.standing.filter(row => !isTheSameSentence(momentSays(row.moment!), refusedWords) && !broughtAgain(row.moment!, refusedWords)) : [], [atWall.kind, kept.standing, refusedWords]);
  const keptWordsSaid = useMemo(() => keptStands.map(row => momentSays(row.moment!)), [keptStands]);
  const firstSaid = lead?.body ?? hunch?.body;
  const keptIsFirstLine = Boolean(firstSaid && keptWordsSaid.some(said => sameWords(said, firstSaid)));
  const hunchProfile = atWall.kind !== 'agent' && !offline && storageScope ? storageScope.profileId : null;
  /* ═══ INTRODUCTIONS (design "Introductions: visit, preview, shared line,
     chat, ended", 2026-11-29) ═══
     Two consenting people close in meaning, introduced by light alone: no
     save, reading or principle of either is ever shown. Only on your own
     home, never on an agent's wall and never offline; the server decides
     what may be shown (`lib/introductions.ts`), in the reading's place.
     Introductions belong to the SESSION's own human profile: on any other
     profile's view the hook does not run and nothing is drawn. */
  const introSession = useOptionalAuth()?.profile;
  const introNow = useIntroductions(atWall.kind === 'self' && hunchProfile && introSession?.type === 'human'
    && introSession.id === hunchProfile ? hunchProfile : null);
  const intro = stays.one('visit', introNow.stage ? introNow : null, introNow.stage ?? '', introNow.off) ?? introNow;
  const { visit, people } = useVisits(intro.stage ? intro.stage === 'people' ? 'people' : 'visit' : null), atDoor = !stillDays && Boolean(intro.stage === 'people' ? people : intro.stage && visit);
  const heldFirstPlace = stoodFirst && !stillDays && stoodFirst.at === presses.current && (opened.current.done || presses.current !== opened.current.from)
    /* what was asked and has its answer holds nothing */
    && !(stoodFirst.what === 'asked' && askedPrinciple === null || stoodFirst.what === 'door' && !atDoor || stoodFirst.what === 'claim' && !claimQueue.some(claim => claim.status === 'emerging')) ? stoodFirst.what : null;
  /** What is no question of its own: the rest that is asked has its dot behind it. */
  const plainHeld = heldFirstPlace === 'line' || heldFirstPlace === 'said' || heldFirstPlace === 'import';
  /* THE FIRST DOT IS THEIR TOP OF MIND, WITH NO EXCEPTION ONCE THERE IS ONE (founder,
     2026-12-29: "the first one should always say top of mind and then show the top
     of mind"). A sentence to answer and somebody at the door took its place as home
     opened; each has a dot behind it now. Before there is a reading they stand in
     its place, as before: there is nothing for them to displace. */
  const hasLead = Boolean(lead), ownStands = hasLead || hunch !== null || plainHeld, asksPrinciple = ownStands && askedPrinciple !== null, visits = ownStands && atDoor;
  /* ═══ A QUESTION OF MONTHS AGO, ANSWERED SINCE WITHOUT THEIR MEANING TO
     (2026-12-29) ═══ On a dot behind the first and never on it, for the day it
     is first said; then never again (`api/lib/asked-before.ts`). Their own home
     only, and not offline: it rests on two things a press must be able to show. */
  const monthsHeld = hasLead && atWall.kind === 'self' && !offline && !stillDays ? topOfMind?.asked ?? null : null;
  /* Not while one of today's lines says it already (their correction can come back as one), nor
     once they said no to that sentence on this page: the server drops it too, when it is read again. */
  const monthsNow = useMemo(() => { if (!monthsHeld) return null;
    const lines = [lead, ...linesBehind].flatMap(row => row ? [row.body] : []);
    return isTheSameSentence(monthsHeld.closer ?? monthsHeld.sentence, lines) || isTheSameSentence(monthsHeld.question, lines)
      || !monthsHeld.closer && [monthsHeld.sentence, monthsHeld.question].some(said => isTheSameSentence(said, refusedWords)) ? null : monthsHeld; }, [monthsHeld, lead, linesBehind, refusedWords]);
  const monthsAsked = stays.one('months', monthsNow, monthsNow?.id ?? ''), asksOfMonths = Boolean(monthsAsked) && !(!monthsAsked!.closer && isTheSameSentence(monthsAsked!.sentence, refusedWords));
  /* WAKA ON THE HOME SCREEN, ONCE (2026-12-29; `lib/home-screen`): only after a
     thought of theirs has landed, and behind it. In the visit it landed in, its
     dot is the next one; on a later day it is the last of them. */
  const cohort = useCohortSeat(storageScope);
  const broadcastFeed = useBroadcastFeed(
    atWall.kind === 'self' && !offline ? storageScope : null,
    cohort.seats.length > 0,
  );
  const sharedNow = atWall.kind === 'self' && !offline && !stillDays ? broadcastFeed.shared.find((item) => !item.own) ?? null : null;
  /* Taken back by who sent it, or answered on another device: it goes. */
  const sharedStood = useRef<string | null>(null), sharedGone = broadcastFeed.heard && !offline && sharedStood.current !== null && !broadcastFeed.shared.some(item => item.id === sharedStood.current);
  const leadSharedItem = stays.one('broadcast', sharedNow, sharedNow?.id ?? '', sharedGone);
  sharedStood.current = leadSharedItem?.id ?? null;
  /* ONE OF THEIR OWN, BROUGHT BACK (2026-12-29; `components/BroughtBack`): on the dot
     behind the first. Opening home is always the first line (founder, 2026-12-29), so it
     never comes up by itself, and it is not counted as seen until they are at it. It does
     not wait for a reading: an evening happens once. While WAKA rests no week is offered to
     be read: the press would answer nothing. One already written still stands. */
  const broughtNow = useBroughtBack(atWall.kind === 'self' && !offline && !stillDays ? storageScope?.profileId ?? null : null, atNowView);
  const weekToRead = restsNow && broughtNow?.back.kind === 'week' && !broughtNow.back.reading;
  const brought = stays.one('back', weekToRead ? null : broughtNow, broughtNow ? [broughtNow.back.kind, ...broughtNow.back.items.map(row => row.id)].join() : '', weekToRead);
  const plainBack = plainlyBack(brought), backStands = Boolean(brought) && !(plainBack && refusedWords.includes(feltSave(plainBack.id)));
  const screenNow = useHomeScreenOffer(), screenWay = useHomeScreenWay();
  const screenFits = Boolean(screenNow) && !stillDays && atWall.kind === 'self' && !offline
    && (hasLead || keptStands.some(row => row.moment?.kind === 'thought' || row.moment?.kind === 'link'));
  const screenOffer = stays.one('home-screen', screenFits ? screenNow : null, String(screenFits && screenNow)), offersHomeScreen = Boolean(screenOffer);
  /* In the app only, and once: there is somebody to hear from (`lib/notices`). */
  const noticesNow = useNoticesOffer() && !stillDays && atWall.kind === 'self' && !offline, offersNotices = stays.one('notices', noticesNow || null, String(noticesNow)) === true;
  /* The evening a program of theirs ended, once. */
  const film = useSeasonFilmOffer(atWall.kind === 'self' && !offline ? storageScope : null, cohort.seats), filmNow = film.offered && !stillDays, offersFilm = stays.one('film', filmNow || null, String(filmNow)) === true;
  /* The day after, and that day only: the line their program wrote about the day before. */
  const nightNow = useLastNight(atWall.kind === 'self' && !offline && !stillDays ? storageScope : null, cohort.seats);
  const lastNight = stays.one('last-night', nightNow, nightNow?.id ?? '');
  const saysLastNight = Boolean(lastNight) && !refusedWords.includes(lastNight!.body) && !(firstSaid && sameWords(lastNight!.body, firstSaid));
  /* What a face keeps near and no reading holds: always behind the first line, each under its own name. */
  /* With the network gone for a moment they stand. One they said no to on another device goes; a no pressed here can be taken back. */
  const nearStood = useRef(false);
  const nearLines = useMemo(() => atWall.kind !== 'self' || offline && !nearStood.current ? [] : felt.near.filter(row => !refusedWords.includes(row.text) && (noGiven.current.has(row.text) || noTaken.current.has(row.text) || !topOfMind?.felt?.told.some(one => one.text === row.text && one.reaction.kind === 'no')) && !(row.near === 'save' && deletedHere.current.has(row.id)) && !row.saves.some(save => deletedHere.current.has(save.id)) && !(row.near === 'save' && row.id === plainBack?.id) && !(row.near === 'night' && lastNight?.id === row.id)
    && ![lead?.body, hunch?.body, ...linesBehind.map(one => one.body), ...keptWordsSaid, monthsAsked?.sentence].some(said => said && (sameWords(said, row.text) || row.near === 'save' && said === row.id))),
  [atWall.kind, offline, felt.near, plainBack?.id, topOfMind?.felt?.told, refusedWords, lastNight?.id, lead?.body, hunch?.body, linesBehind, keptWordsSaid, monthsAsked?.sentence]);
  nearStood.current = nearLines.length > 0;
  const ownFieldThere = (SEASON_FILM_OPEN || WAKA_CARD_OPEN) && phase === 'ready' && atWall.kind === 'self' && !offline;
  useEffect(() => {
    if (!ownFieldThere || !storageScope) return;
    const everything = () => loadInspirations(undefined, { scope: storageScope });
    void forgetGoneFilmPicks(storageScope, everything); void forgetGoneCardLines(storageScope, everything);
  }, [ownFieldThere, storageScope]);
  /* A question still being read again, or an offline moment, takes no question away (`loadClaims` keeps the one in front). */
  const reviewStands = stays.one('review', canOfferReview || null, String(canOfferReview), toReview === 0) === true;
  /* ═══ NEVER TWO QUESTIONS (2026-12-30) ═══ The film of the evening goes first, then what is brought
     back, a principle, somebody to agree to, a pattern, a pair. An offer asks too, so it is last and waits for all of
     them, and, as the pair does, for what is asked in the first place (`firstPlace`) or by a line behind it. The rest wait with no dot. The one they are reading
     keeps its place when another comes, and what is brought back waits for a pair they are at, which is a game.
     `one-ask.test` holds the table. */
  const reading = promptChoiceRef.current.scope === promptScope ? promptChoiceRef.current.kind : 'reading', atDoorAsks = atDoor && intro.stage === 'ask-consent';
  /* What the first place says or asks where there is no top of mind: known further down, and set before anything is drawn. */
  const [firstPlace, setFirstPlace] = useState<FirstPlace>('loading'), mayOffer = firstPlace !== 'loading' && firstPlace !== 'asks' && !linesBehind.some(asksIt);
  /* A line behind may be a question too: it is one of the asks. The one they are reading keeps its place, and what else is asked waits. */
  const lineRead = linesBehind.some(row => asksIt(row) && reading === `line:${row.id}`);
  const asks = ([offersFilm ? 'film' : null, backStands && reading !== 'pair' ? 'back' : null, askedPrinciple ? 'asked' : null, atDoorAsks ? 'visit' : null, reviewStands ? 'review' : null,
    pairGame && !pairGame.picked && (mayOffer || reading === 'pair') ? 'pair' : null, offersHomeScreen && (mayOffer || reading === 'home-screen') ? 'home-screen' : null, offersNotices && (mayOffer || reading === 'notices') ? 'notices' : null] as const).filter(one => one !== null);
  const askRead = useRef<(typeof asks)[number] | null>(null), readNow = asks.find(one => one === (hasLead || hunch || reading !== 'reading' ? reading : askRead.current));
  const oneAsk = lineRead || heldFirstPlace === 'import' ? null : readNow ?? asks[0] ?? null; askRead.current = oneAsk === 'home-screen' || oneAsk === 'notices' || oneAsk === 'film' ? null : oneAsk;
  const isOffer = oneAsk === 'home-screen' || oneAsk === 'notices';
  const bringsBack = oneAsk === 'back', doorWaits = atDoorAsks && oneAsk !== 'visit';
  /** Where bringing things in has got to: said below. */
  const [importRun, setImportRun] = useState<null | 'bringing' | 'reading'>(null);
  /* ═══ THEIR SAVE IS ANSWERED FIRST (2026-12-31, `lib/save-first`) ═══ */
  /** Ends what is on its way to WAKA (`lib/give-to-waka`). */
  const giving = useRef<(() => void) | null>(null);
  const closeAfterSaveRef = useRef(false), [pressedSave, setPressedSave] = useState(false), [owedSaved, setOwedSaved] = useState(false), /** How many picked from their day are on their way: one that was quicker does not let go of the one before it. */ [picksGoing, setPicksGoing] = useState(0), keepsPick = picksGoing > 0, hardWaits = useRef(false), helpWaits = useRef<Help | null>(null);
  const unreadNow = useUnreadSave(atWall.kind === 'self' ? storageScope : null), unreadHere = unreadNow && !kept.knows(unreadNow.id) && unreadNow.until > Date.now() ? unreadNow : null;
  const waitsSaid = charSay !== '' && (['weekWaiting', 'worldSendsItself', 'worldChatSending', 'worldImportBringing'] as const).some(key => t(locale, key) === charSay);
  if (!outbox.waiting && !pressedSave && !waitsSaid) hardWaits.current = false;
  /* HELP NEVER WAITS FOR THE NETWORK, NOR FOR A SLOW SERVER (2026-12-31, `lib/help-heard`): heard on this device in what they
     pressed Save on, and in what still waits as home is opened again. The one button stands under the words that it waits, and
     is the same one, where it was, once it is saved. */
  if (outbox.help) { helpWaits.current = orHeard(helpWaits.current, outbox.help); hardWaits.current = true; }
  else if (!outbox.waiting && !pressedSave && !waitsSaid && charSay !== t(locale, 'worldSavedAfterWait')) helpWaits.current = null;
  const newestKept = kept.newest && !kept.newest.late ? kept.newest : null;
  const saveFirst = useSaveFirst(promptScope, { sending: pressedSave || keepsPick, brings: importRun !== null, saysWaiting: waitsSaid || charSay === t(locale, 'worldSavedAfterWait'), hardWaits: hardWaits.current && (outbox.waiting || waitsSaid), unanswered: kept.unanswered, owed: owedSaved || unreadHere !== null,
    hurts: Boolean(newestKept && (newestKept.quiet || isHard(newestKept.own))), asks: stillAsks, still: stillDays, released: () => stays.placed() });
  const saveHolds = saveFirst.holds && atWall.kind === 'self', saveFirstRef = useRef(saveFirst); saveFirstRef.current = saveFirst;
  /** A save's own words stand over home, answered or not. */
  const saysOfSave = waitsSaid || charSay === t(locale, 'worldBubbleKept') || charSay === t(locale, 'worldSavedAfterWait');
  /* WITH NO GUESS TO SAY, WHAT IS ASKED COMES FIRST, UNDER ITS OWN NAME (2026-12-30). The same
     pattern stood on both dots: first bare, with Yes and No, then as "Is this you?". */
  const askHadItsDays = (statement: string) => hadItsDays(stoodHere(storageScope?.profileId ?? null, openingDay())(statement));
  const asksNowFirst = !putOffHere && !firstThinks && !hasLead && !hunch && oneAsk === 'review' && hunchAsked && !intro.stage && claimQueue.some(claim => claim.status === 'emerging')
    && !(claimQueue[0] && askHadItsDays(claimQueue[0].statement));
  /* Which of the two is first, the question or what WAKA says, is held once it has been in front of them. */
  const firstShown = useRef(false), firstHeld = stays.one('first', firstShown.current ? { asks: asksNowFirst } : null, String(asksNowFirst), putOffHere);
  const asksFirst = !saveHolds && (firstHeld?.asks ?? asksNowFirst) && oneAsk === 'review' && !firstThinks && !hasLead && !hunch;
  /* That there was nothing to say was in front of them: what comes in then is a dot, and takes the place at their next press. */
  const [quietMet, setQuietMet] = useState<number | null>(null), quietStays = quietMet === presses.current || heldFirstPlace === 'said';
  const nextGuess = useRef<ApiHunch | null>(null), [, nextGuessCame] = useState<ApiHunch | null>(null);
  const cameWaits = !hasLead && !hunch && (nextGuess.current !== null || readingWaits);
  /* Their words over one thing stand, and WAKA is thinking another over (2026-12-31: of two put right, the first was at no dot). */
  const heardOverThought = notQuite?.phase === 'heard' && (rethought !== null || thinking.length > 0);
  const linesNow = useMemo<CompanionPrompt[]>(() => {
    if (correcting) return heardOverThought ? ['reading', 'came'] : ['reading'];
    if (stillDays) { const help = keptStands.filter(row => row.moment!.kind === 'help' && !row.after && !(saysHere && row.over)).map(keptKey);
      /* That it is here is said with the help, too: a dot for that alone had nothing on it. */
      return saysHere && help.length ? help : ['reading', ...help]; }
    /* What the first line says already is not said again behind it. An early guess
       has no name to keep, so what they are reading keeps its place there. */
    const says = keptStands.filter(row => (!hasLead || !firstSaid || !sameWords(momentSays(row.moment!), firstSaid)) && !thinking.some(one => sameWords(momentSays(row.moment!), one.old)));
    if (saveHolds && !refusedAlone) return newestKept && keptStands.includes(newestKept) ? [keptKey(newestKept)] : ['reading'];
    if (refusedAlone) return ['refused', ...says.filter(row => !row.after).map(keptKey)];
    /* THEIR OWN FIRST THOUGHT IS BEFORE ANYTHING THAT CAME IN FROM OTHERS (founder, 2026-12-30: "the first one should
       always say top of mind"). Where a save's thought stands for the first line, the list's line had stood over it.
       And that there is nothing to say is said only when there is nothing: with one thing to say, that is said. */
    const ownKept = hasLead && lead?.from !== 'nothing' || hunch && !keptIsFirstLine ? undefined : says.find(row => firstSaid && sameWords(momentSays(row.moment!), firstSaid)) ?? says.find(row => !row.after) ?? says[0];
    const next = says.filter(row => !row.after && row !== ownKept).map(keptKey);
    const quiet = firstPlace === 'quiet' || firstPlace === 'soon' || firstPlace === 'rests';
    const night = saysLastNight ? ['last-night' as const] : [], near = nearLines.map(nearKey), own: CompanionPrompt[] = ownKept ? [keptKey(ownKept)] : quiet ? [...night, ...near, ...(ownPrinciple && firstPlace === 'quiet' ? ['principles' as const] : [])].slice(0, 1) : [];
    const says1st = own.length > 0 || firstPlace === 'quiet' && !quietStays && Boolean(leadSharedItem || bringsBack);
    const first: CompanionPrompt[] = asksFirst ? [...own, 'review'] : keptIsFirstLine && !hasLead || says1st && firstPlace === 'quiet' && !quietStays ? own
      : (quiet || firstPlace === 'asks') && !quietStays && own.length ? [...own, ...(firstPlace === 'rests' || firstPlace === 'asks' ? ['reading' as const] : [])] : ['reading', ...own];
    const list: CompanionPrompt[] = [...first, ...(cameWaits ? ['came' as const] : []), ...(refused ? ['refused' as const] : []), ...(leadSharedItem ? ['broadcast' as const] : []), ...(bringsBack ? ['back' as const] : []), ...next, ...night, ...(oneAsk === 'film' ? ['film' as const] : []), ...(oneAsk === 'home-screen' && own.length + next.length ? ['home-screen' as const] : []), ...(asksOfMonths ? ['months' as const] : []),
      ...(atWall.kind === 'self' ? linesBehind.filter(row => !(oneAsk && asksIt(row)) && !keptWordsSaid.some(said => sameWords(row.body, said))).map(row => `line:${row.id}` as const) : []), ...near,
      ...says.filter(row => row.after && row !== ownKept).map(keptKey), ...(visits && !doorWaits ? ['visit' as const] : []), ...(asksPrinciple && oneAsk === 'asked' ? ['asked' as const] : []),
      ...(oneAsk === 'review' && !asksFirst ? ['review' as const] : []), ...(ownPrinciple && !(hasLead && firstSaid && sameWords(ownPrinciple, firstSaid)) ? ['principles' as const] : []), ...(pairAsks && !bringsBack && (oneAsk === 'pair' || pairPicked) ? ['pair' as const] : []), ...(oneAsk === 'home-screen' && !(own.length + next.length) ? ['home-screen' as const] : []), ...(oneAsk === 'notices' ? ['notices' as const] : [])];
    /* The line it thinks about again is said once, where it does. */
    if (rethought !== null) return ['reading', ...new Set(list.filter(kind => kind !== 'reading' && !keptStands.some(row => keptKey(row) === kind && sameWords(momentSays(row.moment!), rethought)) && !linesBehind.some(row => kind === `line:${row.id}` && sameWords(row.body, rethought))))];
    /* Its place is there while it thinks, also when the reading that came meanwhile says nothing. */
    return [...new Set(firstThinks ? ['reading' as const, ...list] : list)];
  }, [correcting, heardOverThought, cameWaits, rethought, thinking, refused, refusedAlone, leadSharedItem, oneAsk, asksFirst, bringsBack, doorWaits, nearLines, ownPrinciple, pairAsks, pairPicked, linesBehind, atWall.kind, keptStands, keptIsFirstLine, keptWordsSaid, hasLead, lead, hunch, firstSaid, visits, asksPrinciple, asksOfMonths, firstPlace, quietStays, saysLastNight, stillDays, saysHere, saveHolds, newestKept]);
  /* THE DOTS KEEP THEIR ORDER (founder, 2026-12-30). A film's evening and what came in for a
     list wait behind a dot like anything else: they came up over what was being read. */
  /* What it says comes from a few answers, in any order: until the first line has come up whole, or
     they pressed or saved, each takes the place it has, so their own thought is first whichever was heard first. */
  const opening = !opened.current.done && presses.current === opened.current.from && (promptChoice.scope !== promptScope || promptChoice.kind === 'reading');
  useEffect(() => opened.current.done || firstPlace === 'loading' || !atNowView ? undefined : whenInFront(OPENING_MS, () => { opened.current = { ...opened.current, done: true }; setPromptChoice(promptChoiceRef.current); }), [opened, openings, firstPlace, atNowView, promptChoiceRef]);
  const chosen = promptChoice.scope === promptScope ? promptChoice.kind : 'reading';
  /* A question that is first stands in the reading's own place: what comes there later is first too. */
  const inPlace = (kind: CompanionPrompt): CompanionPrompt => asksFirst && kind === 'review' ? 'reading' : kind;
  const promptLines = useSameLines(correcting || refusedAlone ? linesNow : stays.order(linesNow.map(inPlace), inPlace(chosen), opening).map((kind): CompanionPrompt => asksFirst && kind === 'reading' ? 'review' : kind));
  /** Whether anything stands to be read: what came by itself is not said over it. */
  const somethingIsRead = useRef((): boolean => false); somethingIsRead.current = () => Boolean(charSayRef.current || lead || hunch || promptLines.length > 1 || keptRef.current.holds());
  const companionPrompt = !opening && promptLines.includes(chosen) ? chosen : promptLines[0]!;
  promptChoiceRef.current = { scope: promptScope, kind: companionPrompt };
  const quietShown = firstPlace === 'quiet' && companionPrompt === 'reading' && atNowView && !stillDays;
  useEffect(() => quietShown ? whenInFront(LINE_MET_MS, () => setQuietMet(presses.current)) : undefined, [quietShown, presses]);
  useBroughtShown(brought, companionPrompt === 'back' && atNowView && !mouthOpen && !charSay && !reviewing);
  /* What is answered goes by its own rules. Before there is a reading, somebody at the door and a principle stand in its place. */
  useAnswersSpend(() => !atNowView ? viewNavigation.view?.open === 'principles' || viewNavigation.view?.principleId ? ['asked', 'principles'] : [] : companionPrompt !== 'reading' ? asksFirst && companionPrompt === 'review' ? ['review', 'first'] : [companionPrompt] : ownStands ? [] : ['asked', 'visit', 'first'], stays.spend);
  /* A LINE THAT WENT IS NO LONGER WHAT THEY CHOSE (review, 2026-12-28): the
     choice was kept for a dot that had gone, so the next one of its kind came up
     in the bubble with no press. A pair's dot goes only while something else is
     said, and a question's while the questions are read again: both come back. */
  useEffect(() => {
    if (opening || promptChoice.scope !== promptScope || promptChoice.kind === companionPrompt
      || promptChoice.kind === 'review' && !queueLoaded) return;
    setPromptChoice({ scope: promptScope, kind: companionPrompt });
  }, [promptChoice, promptScope, companionPrompt, queueLoaded, opening]);
  /** One of the lines behind the first, while it is the one being said. */
  const nearSaid = nearLines.find(row => nearKey(row) === companionPrompt) ?? null;
  const lineBehind = atWall.kind === 'self' ? linesBehind.find(row => `line:${row.id}` === companionPrompt) ?? null : null;
  /* ═══ WHAT IT WANTS TO ASK IS ASKED (founder's rulings, 2026-12-28: a row says
     what a press gives, and the bubble says the thing itself) ═══ The dot said
     "I have a question for you" over "Ask me", and the press opened a sentence
     that was not a question. The card itself is what the dot says now, answered
     where it stands. REPLACES the invitation (2026-10-15); an old claims link
     still opens the sitting. */
  /* Its page is over it, not instead of it: the question is still waiting there. */
  const asksHere = companionPrompt === 'review' && !saysOfSave && (atNowView || Boolean(viewNavigation.view?.note || viewNavigation.view?.line)) && !reviewing;
  /* The glasses, for a question that is not the review's card: a broadcast's, and one of their own brought back. */
  const askingBroadcast = companionPrompt === 'back' && atNowView || companionPrompt === 'broadcast' && Boolean(leadSharedItem) && (atNowView || Boolean(viewNavigation.view?.note || viewNavigation.view?.line)) && !reviewing && !charSay;
  const asking = reviewing || asksHere;
  const viewOpen = viewNavigation.view?.open ?? null;
  /* The rules (and the fourth case, offline: the link is dropped) live in
     `lib/open-claims-link.ts`. */
  useOpenClaimsLink({
    ready: phase === 'ready', asked: viewOpen === 'claims', offline, queueLoaded, toReview,
    consume: () => {
      const nav = viewNavigationRef.current;
      nav.write({ ...(nav.view ?? EMPTY_VIEW), open: null }, { replace: true, query: nav.query });
    },
    openReview: () => setReviewing(true),
  });
  /* THE FIRST CARD HAS FOCUS ON THE WAY IN, so ← and → answer it at once —
     the card owns its arrows only while it is focused (see `ClaimSlip`). */
  useEffect(() => {
    if (!reviewing) return;
    /* `.jar-pick-slip`, not `.jar-pick`: the wrapper takes no focus; the slip
       is what holds `tabIndex` and the keys. */
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>('.jar-pick-slip')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [reviewing]);
  /* THE CREATURE STEPS ASIDE WHILE THE AGENT ASKS. Founder, 2026-10-15,
     approved: on a phone the why-not list covered the lower half of the
     creature, and two characters stacked on each other muddy who is
     speaking. So while the agent asks, the creature rises a little and its
     bubble fades (`.jar--agent-asking`); answering or skipping brings it
     back, which also reads as "done". */
  const agentAsks = Boolean(harvestWhy) && !mouthOpen;
  /* GLASSES ON FOR THE SITTING. The creature reads with you while you review
     — see `think` — and takes them off when the cards run out or you step
     out of it. */
  /* ONLY FOR THE SITTING (2026-11-09). For a day they also went on at rest
     whenever something waited to be reviewed; founder: "this glass mode is
     only when agent asks u if certain things are still true". So the
     creature at rest is its plain self, and the review is offered by a tap,
     like every other bubble (`companionPrompt` 'review'). */
  useEffect(() => {
    /* NO RISE (founder, 2026-12-27, of the creature in the top third of a
       desk with two thirds of the window empty under it): a sitting is said
       in the bubble over the creature, so the creature stands where home
       stands it. It rose (`sit`, the world's `liftForReview`) to give a card
       beneath it the room; nothing is beneath it now but a "why", which
       has its own step aside (`stepAside`, above). */
    simApiRef.current?.think((asking || askingBroadcast) && !mouthOpen);
  }, [asking, askingBroadcast, mouthOpen]);
  /* A candidate whose card is mid-trip, and those whose keep failed while it
     was: a failure that lands before the card has gone is held until it
     has, so the queue is never rewritten from under a card in flight. */
  const harvestLeavingRef = useRef(new Set<string>());
  const harvestReturnRef = useRef(new Set<string>());
  /**
   * CORRECTING A CLAIM — THE ONLY PLACE IN THE PRODUCT THAT TAKES TYPING
   * BESIDES THE ONE BOX.
   *
   * This state is what is left of five components (2026-10-10). Founder's
   * workflow design, on the writing-based reflection flow that used to live
   * here: *"Review isn't a smaller version of confirm — it's a different
   * mental model. Its placeholder is 'What comes to mind?'. It generates open
   * questions, collects written answers, and carries draft storage, draft
   * copying, draft discarding, and 'this device couldn't keep your draft'
   * recovery. Confirming a claim needs none of that. Typing happens in one
   * place only: when you correct."*
   *
   * So: one field, one claim, no draft lifecycle. `text` lives in memory for
   * as long as the field is open and goes to the server with the verdict it
   * belongs to. There is deliberately NO localStorage behind it — a draft
   * store is the thing that was just deleted, and re-growing one here for a
   * sentence that is two taps from being saved would be the fold undoing
   * itself. What protects the words instead is that the field does not close
   * on failure: `failed` keeps them on screen with the reason beside them.
   *
   * WHY IT HANGS OFF "NOT TRUE" AND NOT "PARTLY". Also the founder's
   * instruction — *"one text field, reached only after 'not quite'"*. Partly
   * used to open a rewrite of the claim's own wording here, and that act is
   * not lost: it still lives on the reading's ground rows, where the sentence
   * sits in its own context and rewording it is the point. In the queue,
   * partly is now exactly as cheap as yes — one press, no round trip — and
   * the generator already reads it ("a verdict of partly is an invitation to
   * sharpen, not an arbitration"; `docs/six-laws.md`, Law 10).
   */
  /* `correcting` WENT WITH THE FIELD IT HELD. It tracked which claim had its
     two-row correction textarea open, and the textarea is gone: founder,
     "when the user clicks on partly and not true, can we open a chat
     experience rather than asking user to answer in that small space?" The
     paragraphs above describe a decision about `partly` that still stands —
     it files at once, with no round trip — and the state that made "not
     true" the expensive answer has no job left; "Not anymore" files at once
     and the receipt line offers the conversation. */
  /**
   * AND THE QUEUE BELONGS TO THE WALL YOU ARE STANDING ON.
   *
   * Founder: "the claims should also be different per my agent and me no?"
   * They should, and for a sharper reason than consistency: a claim is a
   * reading of what someone has KEPT, and an agent keeps its own things on
   * its own wall. Asking you to rule on a sentence drawn from your archive
   * while you are standing in your agent's is asking the wrong person about
   * the wrong material — and the verdict would be recorded against whichever
   * profile the request happened to default to.
   */
  /**
   * AN AGENT CONFIRMS ITSELF, SO IT NEVER ASKS YOU.
   *
   * Founder: "my agent should never have claims user should confirm since
   * agent should self confirm right?"
   *
   * Right, and the reason is what a claim IS. The question on a claim is "is
   * this true of you?" — it is asking the subject to recognise themselves in
   * a sentence drawn from their own material. You are the only one who can
   * answer that about you. Handing an agent's claims to you asks you to
   * certify someone else's self-description, which is not a judgement you are
   * in a position to make and not one the loop wants: the confidence it would
   * feed back into belongs to the agent's reading, not yours.
   *
   * So standing on an agent's wall there is no queue at all. The agent's own
   * material still forms claims on the server — nothing about generation
   * changes — they are simply never put to you. The creature on that wall has
   * nothing to ask, which is also why its speech is the only thing it offers
   * there.
   *
   * NOT the same as hiding them. `undefined` would have asked for YOUR claims
   * while standing in the agent's ground — the bug this block was written to
   * stop, and the reason the queue is keyed to the wall at all.
   */
  const standingAsAgent = atWall.kind === 'agent';
  /* Whether a chat of yours still stands: with nothing saved, the round Chat
     is drawn only then (see the bar). */
  const earlierChat = useChatStands(memoryScope?.profileId);
  /**
   * THE BUBBLE GOES DOWN WHILE THE CREATURE TURNS, AND COMES BACK AFTER.
   *
   * Founder: "when the character is spinning from me to my agent, the speech
   * bubble should be gone and it should reappear."
   *
   * WHICH WALL YOU ARE ON is the only honest trigger available here. The
   * dissolve itself lives in the canvas loop — `form.prevBody`, `form.at` —
   * which is a ref the render never reads and must not start reading, because
   * the loop writes it at sixty hertz and a state mirror of it would re-render
   * the whole world every frame. The wall changes on the same beat the turn
   * is armed (see `arriveColumn`), so watching the wall watches the turn.
   *
   * CLEARED ON UNMOUNT AND ON THE NEXT CHANGE, so a fast switch back and
   * forth leaves the bubble hushed until the LAST turn finishes rather than
   * popping it back up mid-spin on the first timer.
   */
  const [turning, setTurning] = useState(false);
  const turnedFrom = useRef<string | null>(null);
  const wallSeat = `${atWall.kind}:${atWall.kind === 'agent' ? atWall.id : ''}`;
  useEffect(() => {
    if (turnedFrom.current === null) { turnedFrom.current = wallSeat; return; }
    if (turnedFrom.current === wallSeat) return;
    turnedFrom.current = wallSeat;
    setTurning(true);
    const timer = window.setTimeout(() => setTurning(false), FORM_HUSH_MS);
    return () => window.clearTimeout(timer);
  }, [wallSeat]);
  /**
   * ═══ CHANGING WALL INVALIDATES SPEECH, THE SAME WAY A PRESS DOES ═══════
   *
   * THIS IS THE SECOND RACE FOUND IN THIS MACHINERY, and the difference from
   * the first one is the whole point of having two guards.
   *
   *   What is said is about ONE wall. A sentence written for the wall you
   *   were on must not be left, or land, over the one you switched to.
   *
   * AND WHAT IS ALREADY UP GOES WITH IT. Founder: "the speech bubble should
   * be gone." The epoch only stops the NEXT write; a sentence that had
   * already landed before the switch would otherwise hang there for the rest
   * of its 4s whisper, over a creature that is now somebody else. That path
   * needs no race at all to reproduce, and it is the half of the bug that is
   * not intermittent.
   *
   * KEYED ON THE WHOLE ADDRESS (`spaceKey`), not on `wallSeat` above.
   * `wallSeat` deliberately collapses every room to one value because the
   * FORM only has two faces, and walking between two rooms turns nothing.
   * Speech is not about form, it is about subject: room A's news is as wrong
   * in room B as yours is on your agent's wall.
   *
   * WHAT DOES NOT CLEAR HERE, decided deliberately:
   *   - the top-of-mind bubble (`lead`) — `notes` is derived per wall and
   *     already returns [] off the self wall, so it is RE-DERIVED rather
   *     than stale. Clearing it would mean re-fetching what the new wall
   *     already knows.
   *   - the resting line (`restingWord`) — likewise computed from
   *     `standingAsAgent` and the new wall's chrome, in the same render the
   *     wall changed in. It cannot be stale.
   *   - the offer bubble — already gone ("an agent should never prompt user
   *     to save something"); nothing left to clear.
   *   Both surviving ones go down for the turn anyway through `turning`,
   *   which is the ruling's original implementation and still correct.
   *
   * `charSay` is the only one of the three that is a property of a MOMENT
   * rather than of a wall, which is why it is the only one that has to be
   * thrown away when the wall changes.
   */
  const spokenFor = useRef<string | null>(null);
  const wallAddress = spaceKey(atWall);
  useEffect(() => {
    /* first render is an arrival, not a switch: the away-window weather is
       told right after it and must not be sealed out of existence */
    if (spokenFor.current === null) { spokenFor.current = wallAddress; return; }
    if (spokenFor.current === wallAddress) return;
    spokenFor.current = wallAddress;
    speechSealed.current = true;
    setCharSay("");
    /* The seal lifts with the turn, for the same reason the turn is how long
       it is: until the creature is facing you again, any sentence would be
       words over the back of its head. See `FORM_HUSH_MS`. */
    const unseal = window.setTimeout(() => { speechSealed.current = false; }, FORM_HUSH_MS);
    return () => { window.clearTimeout(unseal); speechSealed.current = false; };
  }, [wallAddress, setCharSay]);
  const claimsFor = standingAsAgent ? atWall.id : undefined;
  /**
   * WHETHER THE CREATURE'S BUBBLE IS UP AND SPEAKING FOR THE WALL.
   *
   * The poster's empty line consults this so the same sentence is not printed
   * twice on one screen — see the branch in the wall's heading.
   *
   * "NOTHING YET" AND "NOT LOADED YET" ARE DIFFERENT FACTS, and this is where
   * confusing them would do the most damage: a companion that says "I haven't
   * formed anything yet" while the read is still in flight is not slow, it is
   * WRONG, and it says so in the first person. So on your own wall the bubble
   * waits for the read to settle; the poster keeps the loading and failed
   * lines, which are facts about a fetch and not about the companion. An
   * agent's line comes from its own chrome and has nothing to wait for.
   */
  const bubbleHoldsTheLine =
    /* ONLY FOR WALLS THE COMPANION SPEAKS FOR. A room's poster says what the
       ROOM is waiting for, in the room's own voice, and the companion is a
       visitor there — so silencing it in favour of a bubble would replace a
       sentence about the room with a sentence about you. Caught by
       `group-dial`, which lost "Some earlier wording is hidden" off a
       historical version the moment this suppression stopped asking whose
       wall it was on. */
    (atWall.kind === "self" || atWall.kind === "agent") &&
    !mouthOpen && !charSay && !turning &&
    /* AND THE WAIT IS ABOUT THE WALL, NOT ABOUT WHO YOU ARE BEING.
       The paragraph above already says it — "an agent's line comes from its
       own chrome and has nothing to wait for" — and the code then asked
       `standingAsAgent`, which is whether you have SWITCHED FORM, not whose
       wall you are looking at. Travel to your agent's column without
       switching, and this went false while your own reading was still in
       flight, so the suppression below lifted and "I haven't formed anything
       yet" printed across the middle of the screen with the bubble floating
       through the word "formed" — the exact collision the founder reported
       on the self wall, reappearing one column over.

       Founder, with the screenshot: "why are you saying I haven't formed
       anything behind? It should only be a text that it says." */
    (atWall.kind === "agent" || standingAsAgent || readingLoadPhase === "ready");

  answeringAsRef.current = claimsFor;
  /* Which wall a late answer would land on. The basket is the person's own,
     so a response that arrives after they have stepped onto the agent's wall
     is dropped rather than shown there as the agent's (found in review). */
  const standingAsAgentRef = useRef(standingAsAgent);
  standingAsAgentRef.current = standingAsAgent;
  useEffect(() => { if (standingAsAgent) setHarvestWhy(null); }, [standingAsAgent]);
  const claimsOf = useRef<(() => void) | null>(null);
  const loadClaims = useCallback(() => {
    const load = ++queueLoadRef.current;
    if (standingAsAgent) { setClaimQueue([]); setHarvestQueue([]); setReviewLoadFailed(false); setQueueLoaded(true); return; }
    /* Whether the queue on screen is an answer or a load in flight — what an
       old `?open=claims` link waits on before deciding (see above). */
    setQueueLoaded(false);
    setReviewLoadFailed(false);
    void Promise.allSettled([listHarvest(),listClaims({limit:REVIEW_CARD_LIMIT})]).then(([basket,asked])=>{
      if(load!==queueLoadRef.current||standingAsAgentRef.current)return;
      /* Put off today: another may be asked in its place, and it comes back tomorrow. */
      const waits=<Row extends {id:string}>(rows:readonly Row[])=>notPutOff(storageScope?.profileId,rows);
      /* AN OLD INSPIRATION IS NEVER ONE OF THESE (2026-12-29). Home asked "does
         this still matter to you?" of whatever was a month old: a death, an
         illness, the worst night of a year. No list of words closes that. */
      const picks=basket.status==='fulfilled'?waits(basket.value).slice(0,REVIEW_CARD_LIMIT):[];
      const claims=asked.status==='fulfilled'?waits(asked.value.claims):[];
      setHarvestQueue(was=>[...was.slice(0,1),...picks.filter(row=>row.id!==was[0]?.id)].slice(0,REVIEW_CARD_LIMIT));
      /* The one in front stands: it is asked until they answer it, and the rest is as the server has it now. */
      setClaimQueue(was=>[...was.slice(0,1),...claims.filter(row=>row.id!==was[0]?.id)].slice(0,REVIEW_CARD_LIMIT-picks.length));
      setReviewLoadFailed([basket,asked].some(result=>result.status==='rejected'));
      setQueueLoaded(true);
    });
  }, [standingAsAgent,storageScope?.profileId]);
  useEffect(() => {
    if (phase !== 'ready' || offline) return;
    /* The wall changed under the queue, so the old wall's question must not
       stay on screen while the new one is in flight. The half-typed
       correction this also used to clear no longer exists — see the note on
       `correcting` above. */
    if (claimsOf.current !== loadClaims) { claimsOf.current = loadClaims; setClaimQueue([]); setHarvestQueue([]); }
    loadClaims();
    return () => { queueLoadRef.current++; };
  }, [phase, offline, loadClaims]);
  const previousReviewView=useRef(viewOpen);
  useEffect(()=>{
    const previous=previousReviewView.current;previousReviewView.current=viewOpen;
    if(previous&&previous!=='claims'&&!viewOpen&&phase==='ready'&&!offline&&!asking)loadClaims();
  },[viewOpen,phase,offline,asking,loadClaims]);
  const composerOpenRef = useRef(mouthOpen); composerOpenRef.current = mouthOpen;
  /* ═══ THE WORLD STEPS ASIDE FOR A DESTINATION, CANVAS INCLUDED ═════════
     Founder: "I like the now page's navy blue and the other navy blue
     backgrounds are too light. Can I use the exact same background as
     what's under now, with the floating dots and stuff? Why does it have to
     be different?"

     It did not have to be. A destination painted an opaque ground over the
     world — the same token, so the colour matched, but flat: no vignette,
     no dust, no stars. Those come from the canvas, so a page that covers
     the canvas cannot have them, and "too light" is what a ground with its
     vignette removed looks like.

     So the page stops painting and the real world shows through it. The
     DOM chrome already knew how to do this — `.jar--aside` fades the
     bubble, the mouth and the companion's line — and the one thing left
     drawing over the list was the COMPANION itself, on the canvas, where a
     stylesheet cannot reach it. This ref is how the loop hears the same
     fact the class is stating. */
  const simApiRef = useRef<SimApi | null>(null);
  const asideRef = useRef(false);
  /* ═══ THE WALK BETWEEN NOW AND PRINCIPLES ══════════════════════════════
     Founder, 2026-10-15: "clicking principle from now should make agent
     turn right and move right ... and when user is going from principles to
     now, do sth similar." Decided in render, from what the address was a
     moment ago, so the page's first frame already knows it is being walked
     into — a crossing that arrived one render late would flash the page
     whole first. Only between Now and Principles: from Inspirations or a
     chat, the page simply appears, because the creature was not standing on
     screen to walk. */
  /* One page: the list, and the list with one of its cards open. */
  const principlesOpen = viewNavigation.view?.open === 'principles' || pick !== null;
  // One deliberate cycle, with no timer advancing the invitation. Keep the
  // cursor synchronous so rapid taps cannot replay the same choice.
  const notQuiteTimers = useRef<number[]>([]);
  useEffect(() => () => notQuiteTimers.current.forEach(id => window.clearTimeout(id)), []);
  /* WORDS HALF TYPED UNDER A LINE COME BACK WITH IT (2026-12-28; `typed-answers`):
     the phone closed the app on them. Once a visit, on the line or guess they
     answer if it still stands; sent or put away, they go. */
  const typedBack = useRef(false);
  const answerPutAway = (about: string) => keepTyped(storageScope, about, null);
  /* IT DID NOT GO: their words are back in the field. Once they have gone on, what
     they read now stays: the bar says it did not go, and a press on that brings the
     words back (2026-12-30). Never over another answer they have begun since. */
  const [notGone, setNotGone] = useState<null | { profile: string | undefined; asked: NonNullable<typeof notQuite> }>(null);
  /* Also where there is no reading, and also what somebody else left here. */
  useEffect(dropOldTyped, [storageScope?.accountId, storageScope?.profileId]);
  const unsentWords = useUnsentWords(storageScope), writesLine = useRef<string | null>(null);
  useEffect(() => { writesLine.current = null; }, [openLineId]);
  /* THE WAY TO SOMEBODY, WHEREVER THEY PUT SOMETHING INTO WORDS ON HOME (2026-12-31, `lib/help-heard`). An answer to WAKA
     asked nobody whether it said that they need somebody, sent or not. Heard as it is pressed, it stands until their next
     press; what has not gone has it for as long as home says so; and home opened again hears what is still on this device. */
  const [heardTyped, setHeardTyped] = useState<{ help: Help; at: number } | null>(null);
  const hearTyped = useCallback((...words: string[]) => { const help = helpIn(...words); if (help) setHeardTyped(was => ({ help: orHeard(was?.at === presses.current ? was.help : null, help)!, at: presses.current })); }, [presses]);
  const typedOwner = storageScope ? `${storageScope.accountId}:${storageScope.profileId}` : null;
  useEffect(() => { setHeardTyped(null); if (typedOwner) hearTyped(...typedTexts(storageScope)); }, [typedOwner]); // eslint-disable-line react-hooks/exhaustive-deps
  const given = (asked: { unsent?: string; typed?: string } | null | undefined) => asked?.unsent ?? asked?.typed ?? '';
  const notGoneTexts = [...typedTexts(storageScope, about => unsentWords.includes(about)), given(notQuite), given(hunchStep), notGone && notGone.profile === storageScope?.profileId ? given(notGone.asked) : ''].filter(Boolean).join('\u0000');
  const notGoneHelp = useMemo(() => notGoneTexts ? helpIn(...notGoneTexts.split('\u0000')) : null, [notGoneTexts]);
  const typedHelp = atWall.kind !== 'self' || standingAsAgent ? null : orHeard(heardTyped?.at === presses.current ? heardTyped.help : null, notGoneHelp);
  const profileNow = useRef(storageScope?.profileId); profileNow.current = storageScope?.profileId;
  const didNotGo = (asked: NonNullable<typeof notQuite>, text: string) => { if (profileNow.current !== storageScope?.profileId) return;
    const here = notQuiteRef.current?.entryId === asked.entryId, thought = thinkingNow.current.some(one => one.asked.entryId === asked.entryId);
    if (thought) setThinking(was => was.filter(one => one.asked.entryId !== asked.entryId));
    if ((here || thought && !notQuiteRef.current && !hunchStepNow.current) && promptChoiceRef.current.kind === (thought ? placeOfRef.current(asked.old) : 'reading') && !charSayRef.current) { setNotQuite(was => !was || was.entryId === asked.entryId ? { ...asked, unsent: text } : was); return; }
    if (here) setNotQuite(was => was?.entryId === asked.entryId ? null : was);
    setNotGone({ profile: storageScope?.profileId, asked: { ...asked, unsent: text } }); };
  /** A guess is written again under another id and says the very same, so what is typed about it is kept under its words (2026-12-31: three days on, what they had typed was offered nowhere). */
  const guessKey = (says: string) => `guess:${lineKey(says)}`;
  /** A guess as something to answer by itself: a reading may have taken its place since. */
  const ofGuess = (id: string, old: string) => ({ entryId: id, guess: true as const, about: guessKey(old), old, phase: 'asking' as const });
  /* Not under a field they are writing another answer in: its words would go to this one. */
  const bringBack = notGone && !fieldWaits && !notQuite && !hunchStep && notGone.profile === storageScope?.profileId ? () => { const { asked } = notGone; setCharSay(''); setNotGone(null);
    /* A guess that still stands is answered where it stands. */
    if (asked.guess && hunchRef.current?.id === asked.entryId) setHunchStep({ phase: 'asking', old: asked.old, unsent: asked.unsent, typed: asked.typed, pressed: true });
    else setNotQuite({ ...asked, pressed: true }); } : undefined;
  /* Taken up again where it was asked, a guess too: it is not offered once more after it went. */
  useEffect(() => { if (notGone && (notQuite?.entryId === notGone.asked.entryId || notGone.asked.guess && hunchStep?.old === notGone.asked.old)) setNotGone(null); }, [notGone, notQuite, hunchStep]);
  const sendNotQuite = useCallback((text: string) => {
    const asked = notQuiteRef.current;
    if (!asked) return;
    hearTyped(text);
    if (asked.guess) {
      setNotQuite({ ...asked, phase: 'heard', closer: text, unsent: undefined, typed: undefined });
      /* On their way: not offered as unsent to somebody who has pressed on before the answer. */
      wordsSeen(storageScope, asked.about!);
      void orStalled(answerHunch(asked.entryId, { answer: 'not_quite', correction: text }, { profile: storageScope?.profileId })).then(() => { keepTyped(storageScope, asked.about!, null);
        setHunch(was => guessPutRight(was, asked.old, text)); })
        .catch(() => { wordsDidNotGo(storageScope, asked.about!, text); didNotGo(asked, text); });
      return;
    }
    if (asked.save) {
      const save = asked.save;
      /* Nothing is written again for one inspiration: heard is all there is to say, and it stands until they go on. */
      setNotQuite({ ...asked, phase: 'heard', closer: text, unsent: undefined, typed: undefined });
      if (asked.asked) {
        const question = asked.asked;
        void orStalled(correctAsked(question, asked.old, text)).then(() => { keepTyped(storageScope, asked.about!, null);
          setTopOfMind(was => was?.asked?.id === question ? { ...was, asked: { ...was.asked, closer: text } } : was); })
          .catch(() => didNotGo(asked, text));
        return;
      }
      void orStalled(correctSaveReaction(save, asked.old, text, { profile: storageScope?.profileId })).then(() => { if (asked.about) keepTyped(storageScope, asked.about, null); keptRef.current.changed(save); pairGone(save);
        /* An early guess can be that very thought. */
        setHunch(was => guessPutRight(was, asked.old, text)); })
        .catch(() => didNotGo(asked, text));
      return;
    }
    const gone = (of: typeof asked) => (was: typeof thinking) => was.filter(one => one.asked.entryId !== of.entryId);
    setNotQuite(null); setThinking(was => [...gone(asked)(was), { asked: { ...asked, unsent: undefined, typed: undefined }, old: asked.old, on: answeredOn.current }]);
    putRight.current.add(asked.old); setPromptChoice({ scope: promptScopeRef.current, kind: placeOfRef.current(asked.old) });
    void orStalled(createFeedback({ targetType: asked.signal ? 'signal' : 'top_of_mind_entry', targetId: asked.entryId, value: 'partly', correctionText: text })).then(() => {
      keepTyped(storageScope, `line:${asked.entryId}`, null);
      /* Their own words are not a line they have yet to read: they stand for a day (`homeLines`), and take turns after. */
      if (storageScope) keepRead(storageScope.profileId, text);
      if (!thinkingNow.current.some(one => one.asked.entryId === asked.entryId)) return;
      /* Ask for the latest reading, not the version on screen. */
      for (let at = 4_000; at <= 88_000; at += 4_000) notQuiteTimers.current.push(window.setTimeout(() => {
        readingNeedsLatestRef.current = true; verifyReadingRef.current(true);
      }, at));
      notQuiteTimers.current.push(window.setTimeout(() => setThinking(was => was.map(one => one.asked.entryId === asked.entryId ? { ...one, slow: true as const } : one)), 90_000));
      notQuiteTimers.current.push(window.setTimeout(() => setThinking(gone(asked)), 96_000));
    /* It did not go, so nothing is being rethought: the words are back in the field. */
    }).catch(() => didNotGo(asked, text));
  }, [storageScope, pairGone, hearTyped]);
  /* Going on to anything else is going on from it. */
  const heardStands = notQuite?.phase === 'heard';
  useEffect(() => { if (heardStands && !atNowView) setNotQuite(null); }, [heardStands, atNowView]);
  const notQuiteRef = useRef(notQuite); notQuiteRef.current = notQuite;
  /* The new reading landed: it is another one, and does not say the words answered. */
  const readingNow = topOfMind ? `${topOfMind.id}:${topOfMind.version}` : '';
  const answeredOn = useRef<{ reading: string; said: boolean } | null>(null);
  useEffect(() => {
    if (notQuite && !notQuite.save && !notQuite.guess) answeredOn.current = { reading: readingNow, said: Boolean(notes?.some(row => (row.old ?? row.body) === notQuite.old)) };
  }, [notes, notQuite, readingNow]);
  useEffect(() => {
    if (!thinking.length || !notes?.length) return;
    const left = thinking.filter(({ old, on }) => { const says = notes.some(row => (row.old ?? row.body) === old);
      /* Another version that still has the line: nothing closer came of it, so it stands crossed out over their words. */
      const heard = says && on?.reading !== readingNow && notes.some(row => row.old === old);
      return says && !heard || on !== null && !on.said && on.reading === readingNow; });
    if (left.length === thinking.length) return;
    if (!left.length) { notQuiteTimers.current.forEach(id => window.clearTimeout(id)); notQuiteTimers.current = []; }
    setThinking(left);
  }, [notes, thinking, readingNow]);
  /* ═══ A HUNCH FROM THE FIRST SAVES (insight goal, phase 3; canvas "A
     hunch") ═══ Before a reading exists, the creature's main bubble guesses
     out loud and asks "Am I close?". Yes thanks the person and the reading is
     asked for at once; Not quite asks "What's closer?", the answer is typed
     in the bar (the same `answer` the reading's Not quite uses), the old line
     stands struck through while it rethinks, and the new hunch takes its
     place. Written by the server after a save, so home asks again for a
     little while after each save and each answer. */
  const hunchPolls = useRef(0);
  /** Asks for the hunch now and every 2.5s until one other than `notId` is there (or a reading is). */
  /* A GUESS BEING READ IS NOT SWAPPED FOR A NEWER ONE (2026-12-28), as a
     reading is not (`useHeldReading`): it waits until they press on. The page
     it opens is still looking at it, and so is saying what is closer: swapped
     there, "Not quite" went from the page, or answered another guess. */
  const guessRead = useRef(false), guessedAt = useRef(0), questionFirst = useRef(false), firstGuess = useRef(false);
  guessRead.current = hunch !== null && !lead && (hunchStep?.phase === 'asking' || hunchStep === null && guessedAt.current === presses.current);
  /* Nor is a question that stands where the first line would. */
  questionFirst.current = !lead && !hunch && !stillDays && (asksFirst || companionPrompt === 'reading' && (askedPrinciple !== null || claimQueue.some(claim => claim.status === 'emerging'))) && guessedAt.current === presses.current || !lead && !hunch && heldFirstPlace !== null;
  firstTaken.current = hunch !== null && hunchStep === null || questionFirst.current;
  const questionStands = questionFirst.current;
  const guessBeingRead = guessRead.current;
  useEffect(() => {
    const next = nextGuess.current;
    if (guessBeingRead || questionStands || hunchStep || !next) return;
    nextGuess.current = null;
    const opens = firstGuess.current; firstGuess.current = false;
    setHunch(was => was || opens ? next : was);
  }, [guessBeingRead, questionStands, hunchStep]);
  useEffect(() => { guessedAt.current = presses.current; });
  /* No closer guess came: theirs stands where it was, and the guess stays crossed out. */
  const heardGuess = useRef(() => {});
  heardGuess.current = () => {
    if (hunchStep?.phase !== 'thinking') return;
    if (hunchStep.closer) setHunch(was => guessPutRight(was, hunchStep.old, hunchStep.closer!));
    setHunchStep(null);
  };
  const stillDaysNow = useRef(stillDays); stillDaysNow.current = stillDays;
  const pollHunch = useCallback((notId: string | null, tries = 12) => {
    if (!hunchProfile) return;
    const run = ++hunchPolls.current;
    const ask = (left: number) => {
      if (run !== hunchPolls.current) return;
      /* No other guess came: it is not being rethought any more, and what
         stood behind it can be reached again. */
      const again = () => { if (left > 1) window.setTimeout(() => ask(left - 1), 2_500); else if (run === hunchPolls.current) heardGuess.current(); };
      /* "ASKED" IS SAID WITH THE ANSWER, NOT BEFORE IT (2026-12-26): said a
         tick earlier, the day one ask stood in the bubble for that tick and
         the guess then took its place. */
      void fetchHunch({ profile: hunchProfile, onFelt: found => { if (run === hunchPolls.current) setFeltFirst({ profileId: hunchProfile, felt: found }); } }).then(heard => {
        /* Every one of them has had its days, or will have today: what else can be said is asked for, once a day. */
        const more = run === hunchPolls.current && !stillDaysNow.current && asksForAnother(hunchProfile, heard);
        return more ? fetchAnotherHunch({ profile: hunchProfile }).then(another => another ?? heard, () => heard) : heard;
      }).then(next => {
        if (run !== hunchPolls.current) return;
        if (next && (notId === null || newestGuess(next) !== null && newestGuess(next) !== notId)) { if (guessRead.current || questionFirst.current && (opened.current.done || presses.current !== opened.current.from)) { nextGuess.current = next; nextGuessCame(next); firstGuess.current = hunchRef.current === null; } else { nextGuess.current = null; setHunch(next); setHunchStep(was => was?.phase === 'asking' ? was : null); } return; }
        if (!next && notId === null) setHunch(null);
        again();
      }).catch(again).finally(() => setHunchAsked(true));
    };
    ask(tries);
  }, [hunchProfile, opened]);
  useEffect(() => () => { hunchPolls.current += 1; }, []);
  /* On arrival, and after each save while there is no reading yet. */
  const savedCount = inspirations ? inspirations.length + fieldBeyond : null;
  /* One ask on arrival; after a NEW save, keep asking while the job writes
     (code review, 2026-11-26: a first save asked once, found nothing yet,
     and the hunch never showed until the next save or a reload). */
  /* ═══ THE FIRST LINE WAITS FOR WHAT MAY TAKE ITS PLACE (founder law: "the
     world never moves unless the user moved it"; measured 2026-12-26 at
     390x760 with saves and no top of mind) ═══ The bubble said "Nothing to
     say yet…" and, 76ms later with no press, the early guess or the day one
     ask the first hunch read brought. With saves and no reading, what the
     bubble says is not known until that read answers, so until then it is
     not drawn (`bubbleHoldsTheLine` already waits this way for the reading
     itself). Never held for good: a read that has not answered in
     `FIRST_LINE_WAIT_MS` gives the line back. */
  /* (the day home was opened on; `onShown` below moves it on) */
  const dayHere = useVisitRef(homeVisit, 'day', () => openingDay()), [homeDay, setHomeDay] = useState(dayHere.current), lastPress = useLastPress();
  /* A THOUGHT THAT LANDED OVERNIGHT, for somebody with no top of mind who is back for the
     first time: it opens home, before their own line and before anything is asked. With
     a first line of their own it is the dot behind it, as ever (founder, 2026-12-29). */
  const [overnight, setOvernight] = useState<{ of: string; id: string | null } | null>(null);
  const nightOf = `${storageScope?.accountId}:${storageScope?.profileId}:${homeDay}`, thisNight = overnight?.of === nightOf ? overnight : null;
  const before = useLineFromBefore({ thought: !thisNight ? 'asked' : thisNight.id ? 'landed' : 'none', scope: storageScope, rows: inspirations, today: homeDay, ask: hunchProfile !== null && atWall.kind === 'self' && phase === 'ready' && !lead });
  /* The reply to yesterday's save is no news today: their own line of that day goes before it, where there is one. */
  const repliedYesterday = hunch !== null && !hunch.old && !hunchStep && saidYesterday(hunch, openingDay()), linesFirst = repliedYesterday && before.line !== null && !stillDays;
  const hunchHeld = hunchProfile !== null && atWall.kind === 'self' && !lead && !hunch && !hunchAsked && savedCount !== null && savedCount > 0;
  const opensOnThought = before.first && thisNight?.id && !lead && !hunch ? thisNight.id : null;
  const thoughtOpened = useRef('');
  /* With no guess, what waits to be asked is said first (`asksFirst`), so the first line waits once for that too. */
  const [claimsHeard, setClaimsHeard] = useState(false);
  const claimsHeld = hunchProfile !== null && atWall.kind === 'self' && phase === 'ready' && !lead && !hunch && hunchAsked && !claimsHeard && !queueLoaded && savedCount !== null && savedCount > 0;
  useEffect(() => {
    if (queueLoaded) { setClaimsHeard(true); return undefined; }
    if (!claimsHeld) return undefined;
    const id = window.setTimeout(() => setClaimsHeard(true), FIRST_LINE_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [claimsHeld, queueLoaded]);
  /* The thought they read today comes back first, before anything is asked (`lib/read-today`). */
  const lookedBack = useVisitRef(homeVisit, 'looked back', () => false), [, setLookedBack] = useState(false), todays = useMemo(() => savedToday(inspirations, homeDay), [inspirations, homeDay]);
  const readsBack = !lookedBack.current && savesMade.current === 0 && todays.length > 0 && hunchProfile !== null && atWall.kind === 'self' && phase === 'ready' && atNowView && !lead && !hunch && hunchAsked && !stillDays && !charSay && !mouthOpen && !keptStands.length && !kept.looking;
  useEffect(() => {
    if (!readsBack || !keptOwner || !hunchProfile) return undefined;
    let live = true;
    void readToday(todays, hunchProfile, FIRST_LINE_WAIT_MS).then(found => { if (!live) return;
      lookedBack.current = true; setLookedBack(true);
      if (!found || keptRef.current.holds() || feltHereRef.current.of(momentSays(found.moment))?.kind === 'no') return;
      keptRef.current.put({ owner: keptOwner, id: found.id, text: found.text, own: found.text, attachments: [], late: true, moment: found.moment, done: true }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readsBack, keptOwner, hunchProfile, todays]);
  /** What may stand before a question is still being asked for. */
  const askWaits = readsBack || hunchHeld;
  const firstLineHeld = askWaits || claimsHeld || before.held && (!hunch || repliedYesterday) || opensOnThought !== null && thoughtOpened.current !== nightOf;
  useEffect(() => { firstShown.current = !firstLineHeld && phase === 'ready' && hunchAsked; });
  useEffect(() => {
    if (!hunchHeld) return undefined;
    const id = window.setTimeout(() => setHunchAsked(true), FIRST_LINE_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [hunchHeld]);
  const countSeen = useRef<number | null>(null);
  useEffect(() => {
    if (!hunchProfile || lead || savedCount === null) return;
    /* NONE IS A COUNT TOO (final review, 2026-11-27): an account that starts
       empty must see its first save as growth, or the first save asks for the
       hunch once, finds the job not done yet, and stops asking. */
    if (savedCount === 0) { countSeen.current = 0; return; }
    const grew = countSeen.current !== null && savedCount > countSeen.current;
    countSeen.current = savedCount;
    /* A minute after a save (2026-12-30): the server waits twenty seconds for the next one before it writes, and at half
       a minute the asking stopped with the guess seconds away. */
    pollHunch(newestHunch.current, grew ? 24 : hunchRef.current ? 12 : 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hunchProfile, savedCount, Boolean(lead)]);
  const hunchRef = useRef(hunch); hunchRef.current = hunch;
  const newestHunch = useRef<string | null>(null); newestHunch.current = newestGuess(heardHunch);
  /* A reading arriving ends the hunch: the reading is what the creature says. */
  useEffect(() => { if (!lead) return; hunchPolls.current += 1;
    /* Half typed under it as the reading came: the words are not lost with it. */
    const guess = hunchRef.current, left = guess && hunchStepNow.current?.phase === 'asking' ? readTyped(storageScope, guessKey(guess.body)) : null;
    if (guess && left) setNotGone({ profile: storageScope?.profileId, asked: { ...ofGuess(guess.id, guess.body), typed: left.text } });
    setHunch(null); setHunchStep(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead]);
  const hunchStepNow = useRef(hunchStep); hunchStepNow.current = hunchStep;
  const sendHunchCorrection = useCallback((text: string) => {
    const current = hunchRef.current;
    if (!current || !hunchProfile) return;
    hearTyped(text);
    setHunchStep({ phase: 'thinking', old: current.body, closer: text }); setPromptChoice(promptChoiceRef.current);
    void orStalled(answerHunch(current.id, { answer: 'not_quite', correction: text }, { profile: hunchProfile }))
      .then(() => { keepTyped(storageScope, guessKey(current.body), null); pollHunch(newestHunch.current ?? current.id, 24); })
      /* Under it still, the words are back in the field; past it, or with a reading or another guess come, the bar offers them. */
      .catch(() => { const here = hunchStepNow.current?.phase === 'thinking' && hunchStepNow.current.old === current.body;
        if (here && promptChoiceRef.current.kind === 'reading' && !charSayRef.current) { setHunchStep(was => was?.old === current.body ? { phase: 'asking', old: current.body, unsent: text } : was); return; }
        if (here) setHunchStep(was => was?.old === current.body ? null : was);
        if (profileNow.current === hunchProfile) setNotGone({ profile: hunchProfile, asked: { ...ofGuess(current.id, current.body), unsent: text } }); });
  }, [hunchProfile, pollHunch, storageScope, hearTyped]);
  useEffect(() => {
    const ofSave = notes && !standingAsAgent && !offline ? typedOfSave(storageScope) : null;
    if (fieldWaits || stillUnknown || typedBack.current || standingAsAgent || offline || !lead && !hunch && !ofSave) return;
    typedBack.current = true;
    /* A pattern or an earlier line said first is not among the reading's own lines. */
    const row = lead ? [...(leadSaid?.from ? [leadSaid] : []), ...(notes ?? [])].find(row => readTyped(storageScope, `line:${row.id}`)) : undefined;
    const left = row ? readTyped(storageScope, `line:${row.id}`) : !lead && hunch ? readTyped(storageScope, guessKey(hunch.body)) : null;
    if (!left && ofSave) {
      /* WHAT WAKA SAID OF AN INSPIRATION, the same: the device keeps no sentence,
         so the one they were answering is read again. Gone, or put right since,
         the words have nothing to answer. */
      const { about, id, text } = ofSave;
      void lineBeingAnswered(ofSave, storageScope?.profileId).then(line => {
        if (!line) keepTyped(storageScope, about, null);
        else if (opened.current.done || readTyped(storageScope, about)?.unsent) setNotGone({ profile: storageScope?.profileId, asked: { entryId: id, save: id, about, old: line, phase: 'asking', typed: text } });
        else setNotQuite(was => was ?? { entryId: id, save: id, about, old: line, phase: 'asking', typed: text });
      }).catch(() => { /* not read this time: the act on its page still gives them back */ });
      return;
    }
    if (!left) return;
    /* Read late, after the opening: over the line it answers, it opens; over another, it waits for a press. So do words that waited through still days (`wordsWait`). */
    const elsewhere = left.unsent || opened.current.done && !(promptChoiceRef.current.kind === 'reading' && (!row || row.id === lead?.id));
    if (row) { const asked = { entryId: row.id, ...(row.from === 'signal' ? { signal: true as const } : {}), old: row.body, phase: 'asking' as const, typed: left.text };
      if (elsewhere) setNotGone({ profile: storageScope?.profileId, asked }); else setNotQuite(was => was ?? asked); }
    else if (hunch && elsewhere) setNotGone({ profile: storageScope?.profileId, asked: { ...ofGuess(hunch.id, hunch.body), typed: left.text } });
    else if (hunch) setHunchStep(was => was ?? { phase: 'asking', old: hunch.body, typed: left.text });
  }, [notes, lead, leadSaid, hunch, standingAsAgent, offline, storageScope, fieldWaits, stillUnknown]);
  /* `fieldWaits`: what stands in the field as those days begin goes from it, and stays on the device. In danger nothing
     opens there after, either; on a calm day what they press for does. */
  const waited = useRef(false), waitsKnown = fieldWaits && !stillHeld;
  useLayoutEffect(() => { if (waitsKnown) wordsWait(storageScope); }, [waitsKnown, storageScope]);
  useLayoutEffect(() => {
    const begins = fieldWaits && !waited.current; waited.current = fieldWaits;
    const guess = hunchStep && hunchRef.current ? { ...ofGuess(hunchRef.current.id, hunchRef.current.body), unsent: hunchStep.unsent, typed: hunchStep.typed, pressed: hunchStep.pressed, phase: hunchStep.phase } : null, asked = notQuite ?? guess;
    if (!fieldWaits || !notQuite && !hunchStep) return;
    if (!begins && !saysHere && asked && (asked.pressed || asked.typed === undefined && asked.unsent === undefined)) return;
    if (asked?.phase === 'asking') { const { pressed: _pressed, ...left } = asked, text = readTyped(storageScope, asked.about ?? `line:${asked.entryId}`)?.text ?? asked.unsent ?? asked.typed;
      if (text?.trim()) setNotGone({ profile: storageScope?.profileId, asked: { ...left, phase: 'asking', typed: text } }); }
    setNotQuite(null); setHunchStep(null);
  }, [fieldWaits, saysHere, notQuite, hunchStep, storageScope]);
  /** The next line, or the one a dot names. */
  const creatureSpeaks = useCallback((to?: CompanionPrompt, opts?: { fromUser?: boolean; at?: { x: number; y: number } | null }) => {
    if (!atNowView || reviewing) return;
    if (notQuiteRef.current?.phase === 'heard') { setNotQuite(null); setHeardTyped(null); return; }
    if (reviewRetry) loadClaims();
    if (saveFirstRef.current.stays) { closeAfterSaveRef.current = false; setLit(true); if (opts?.at !== undefined) simApiRef.current?.poke(opts.at); feel('light');
      if (litTimer.current !== null) window.clearTimeout(litTimer.current); litTimer.current = window.setTimeout(() => setLit(false), LIT_MS); lineTurned.current(); return; }
    /* FROM THE LINE IT IS ABOUT TO SAY, if a tap is still dissolving: a
       second tap goes one further, it does not repeat the first. */
    const said = promptChoiceRef.current.scope === promptScope ? promptChoiceRef.current.kind : 'reading';
    /* "Saved", or that it waits, stands over a line: past it is that line, not the one after. */
    const over = overLine.current && promptLines.includes(said), current = pendingLine.current ?? (overLine.current ? null : said);
    /* A TAP MOVES PAST THE IMPORT ASK, for this visit only (founder,
       2026-12-15: "start with this screen … and then as you tap on it, it
       would be like, what is something that recently inspired you"). The
       ask is not answered, so it is asked again next time. Set aside as the
       next line lands, not at the tap, so the dissolve still shows it. */
    const passImport = askToImportRef.current && noneSavedRef.current;
    const passLine = said === 'reading' && !charSayRef.current ? passLineRef.current : null;
    /* past the ask, the first line is the reading's (its ask, at none) */
    const next = passImport && promptLines[0] === 'reading' ? 'reading' : to && promptLines.includes(to) ? to : over && pendingLine.current === null ? said : promptLines[((current ? promptLines.indexOf(current) : -1) + 1) % promptLines.length]!;
    pendingLine.current = next;
    /* THE CAPTURED LINE, NOT THE REF AT FIRE TIME. The ref is written back
       to the line on screen at every render, so reading it 480ms later said
       the same line again (code review, 2026-11-29). */
    const speak = () => {
      const kind = pendingLine.current ?? next;
      pendingLine.current = null;
      dissolveTimer.current = null;
      endDissolve();
      setDissolving(false);
      breathe();
      const chosen = { scope: promptScope, kind };
      promptChoiceRef.current = chosen;
      setPromptChoice(chosen);
      presses.current += 1; wroteJustNow.current = false; stays.pressedOn(); keptRef.current.pressedOn(kind.startsWith('kept:') ? kind.slice(5) : null);
      speechSealed.current = false;
      saveFirstRef.current.goesPast(); setCharSay('');
      if (passImport) setImportSetAside(true);
      passLine?.(); lineTurned.current();
    };
    setLit(true);
    setBarBeckon(n => n + 1);
    /* it gives way where it is touched; a dot under it is not its body */
    if (opts?.at !== undefined) simApiRef.current?.poke(opts.at);
    feel('light');
    if (litTimer.current !== null) window.clearTimeout(litTimer.current);
    litTimer.current = window.setTimeout(() => setLit(false), LIT_MS);
    /* NOTHING ELSE TO SAY IS LIGHT, NOT THE SAME WORDS AGAIN (2026-12-28):
       with one line, and that line standing, a tap is answered by the
       creature and the sentence stays where it is. */
    if (!passImport && !passLine && next === current && dissolveTimer.current === null && !charSayRef.current) {
      pendingLine.current = null; presses.current += 1; setPromptChoice({ ...promptChoiceRef.current }); lineTurned.current(); return;
    }
    /* Already dissolving: the line it lands on is the newest one, on the
       same dissolve, with no pop back. */
    if (dissolveTimer.current !== null) return;
    /* Under reduced motion it still goes and comes as a soft fade (the
       stylesheet's `waka-soft-out` / `-in`), only shorter. */
    const still = prefersStillness();
    const canBreathe = typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';
    /* Nothing showing, nothing to dissolve: the next line wells up now. */
    const showing = document.querySelector('.jar .jar-char-bubble .jar-char-bubble-body') !== null;
    if (!canBreathe || !showing) { speak(); return; }
    endDissolve();
    stillBubbles(true);
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Escape') return;
      const target = event.target instanceof Element ? event.target : null;
      /* the creature itself (its press, its dots, the world it stands in)
         is another tap, not a way out; and a face takes no press while its
         thought is leaving, so one on it does not call the thought back */
      if (target?.closest('.jar-char-press, .jar-char-lines, .jar-canvas, .waka-feel, .waka-felt')) return;
      cancelDissolveRef.current();
    };
    pressAway.current = away;
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', away, true);
    setDissolving(true);
    dissolveTimer.current = window.setTimeout(speak, still ? DUR.fade : DUR.dissolve);
  }, [atNowView, reviewing, promptLines, reviewRetry, loadClaims, promptScope, stays, setCharSay, breathe, endDissolve, stillBubbles]);
  const cancelDissolveRef = useRef(cancelDissolve); cancelDissolveRef.current = cancelDissolve;
  /* A SAVE OPENED FROM A LINE COMES BACK TO THAT LINE (2026-12-28): closed,
     it used to land on the first one, not the one that was pressed. Its own
     page comes back to it the same way. */
  /* AND SO DOES EVERY OTHER PAGE, A CHAT, AND A BOX CLOSED WITH NOTHING WRITTEN (founder,
     2026-12-30). Nor does time take them anywhere: a line behind went back to the first
     after six seconds (2026-11-09, "it should return to top of mind after a few sec"),
     which is what they were reading it for. Another wall, or a sitting, begins at the first. */
  useEffect(() => {
    if (!atNowView || reviewing || promptChoice.scope !== promptScope) setCharSay('');
    if (!reviewing && promptChoice.scope === promptScope) return;
    promptChoiceRef.current = { scope: promptScope, kind: 'reading' };
    setPromptChoice(promptChoiceRef.current);
  }, [atNowView, reviewing, promptScope, promptChoice.scope, setCharSay]);

  /** What is being made right now, if anything — the bar becomes that page's own (see the dock). */
  const making: 'inspiration' | 'talk' | null = viewNavigation.view?.compose ? 'inspiration'
    : viewNavigation.view?.conversationId ? 'talk' : null;
  /** On one of the two lists (reached from a new note or chat): the bar is ↩ │ Close. */
  const listing = !making && (viewNavigation.view?.open === 'saves' || viewNavigation.view?.open === 'conversations');
  /* "<" IS ALWAYS HOME between a chat and Past chats, and between the
     notepad and Inspirations (founder, 2026-11-12): neither page records the
     other as where it came from, so there is no list origin to return to. */
  /* A CHAT AND PAST CHATS SWAP IN PLACE (founder, 2026-11-10: "I don't like
     the transition between new chat and past chat"). True while the move is
     between the two, so the page arriving does not fade: their header and
     bar are the same and stand still. Home clears it. */
  const chatSwap = useRef(false);
  /** The question a chat was opened to answer, and which chat that is: `null`
      while it is still new, its id once it is saved. Any other chat (one
      opened from Past chats) never shows it. See `ConversationPanel.opener`. */
  const chatOpener = useRef<{ selection?:OpeningSelection;ask?: string; quote?: string; turn?: boolean; inspirationId?: string; sources?: ReadonlyArray<{ id: string; preview: string; photoId?: string | null; wordless?: boolean }>; whyOf?: Entry; asks?: readonly string[]; say?: string | null; another?: boolean; empty?: boolean; greets?: { line: MessageKey; talk?: string }; id: string | null } | null>(null);
  const chatOrList = Boolean(viewNavigation.view?.conversationId) || viewNavigation.view?.open === 'conversations';
  useEffect(() => { if (!chatOrList) { chatSwap.current = false; chatOpener.current = null; } }, [chatOrList]);
  const lastTalk = useLastTalk(standingAsAgent || !earlierChat || stillDays ? null : storageScope?.profileId ?? null, chatOrList);
  const [crossSeen, setCrossSeen] = useState({ open: principlesOpen, now: atNowView });
  const [principlesCrossing, setPrinciplesCrossing] = useState<{ going: 'in' | 'out'; home: CreatureSpot | null } | null>(null);
  if (crossSeen.open !== principlesOpen || crossSeen.now !== atNowView) {
    /* In: from where the body is drawn (a tap's move is landed first, see
       `toPrinciples`). Out: to where it will stand once any move is over,
       which is where the walk home ends, long after. */
    const going = principlesOpen && !crossSeen.open && crossSeen.now ? 'in' : !principlesOpen && crossSeen.open && atNowView ? 'out' : null;
    const home = going ? simApiRef.current?.creatureAt({ resting: going === 'out' }) ?? null : null;
    if (going === 'in' && home && !prefersStillness()) setPrinciplesCrossing({ going: 'in', home });
    else if (going === 'out' && home && !prefersStillness()) setPrinciplesCrossing({ going: 'out', home });
    else setPrinciplesCrossing(null);
    setCrossSeen({ open: principlesOpen, now: atNowView });
  }
  const walkingHome = principlesCrossing?.going === 'out';
  /* EVERY SURFACE THAT MOUNTS A PAGE, not just the ones that set `open`.
     The first version of this asked `view.open` alone and the chat broke
     immediately: a conversation sets `conversationId`, so the world went on
     drawing its companion and its bubble straight through the page's own
     creature and its opening line — two companions and two sentences on one
     screen. `.waka-page` is the thing that matters here, and these three
     parameters are what mount one. */
  const canvasCovered = Boolean(
    viewNavigation.view?.open || viewNavigation.view?.conversationId ||
    viewNavigation.view?.principleId || viewNavigation.view?.compose,
  );
  /* The walk home is still the page's creature until it arrives. The
     background canvas is visible again and can resume during that walk. */
  /* THE VEIL FIRST, THEN THE BODY (founder, 2026-11-30: opening save or chat
     must not swap to a different-looking screen; review, 2026-11-30: no
     canvas fade). A page's veil (home's ground at 60%, `--page-veil`) fades
     in over `--veil-ms`; the world keeps drawing its creature underneath,
     dimmed with everything else (taps on it already stop), and only once
     the veil is fully in does it set the body aside, draw that frame and
     rest. Back unparks at once, before the veil goes.
     Reduced motion: at once. */
  const [veiled, setVeiled] = useState(false);
  /* Save, a chat and Past chats stand on the veil (the same pages chat.css
     and claims.css draw it for); every other page covers the world as it
     always did. */
  const veilPage = (Boolean(making) && !viewNavigation.view?.open) || viewNavigation.view?.open === 'conversations' || viewNavigation.view?.open === 'line' || viewNavigation.view?.open === 'past' || viewNavigation.view?.open === 'there';
  /* AND A LEAVE GIVES IT BACK AT ITS START (Escape, `leaveAsModal`): the
     world comes back as the page and its veil fade, not after. */
  const [pageLeaving, setPageLeaving] = useState(false);
  useEffect(() => {
    /* A leave that never finishes brings its page back (`leaveAsModal`, 1.5s);
       the world goes aside again with it. */
    let back = 0;
    const leaving = () => { setPageLeaving(true); window.clearTimeout(back); back = window.setTimeout(() => setPageLeaving(false), 1600); };
    document.addEventListener(PAGE_LEAVING_EVENT, leaving);
    return () => { document.removeEventListener(PAGE_LEAVING_EVENT, leaving); window.clearTimeout(back); };
  }, []);
  /* Before paint, so the page's creature is never drawn beside the world's. */
  useLayoutEffect(() => {
    setPageLeaving(false);
    if (!canvasCovered) { setVeiled(false); return undefined; }
    if (!veilPage) { setVeiled(true); return undefined; }
    /* The page's own creature shows (`data-veiled`, chat.css) only once the
       world's is aside. */
    const node = veilElement();
    return whenVeiled(node, () => { const page = node?.isConnected ? node : veilElement(); if (page) page.dataset.veiled = '1'; setVeiled(true); });
  }, [canvasCovered, veilPage, viewNavigation.view?.open, viewNavigation.view?.conversationId]);
  /** The talk with people that is open (`people/PeopleTalk`). */
  const [talkOpen, setTalkOpen] = useState<string | null>(null);
  /** WAKA is out looking for somebody, and draws itself (`people/PeopleOut`). */
  const [creatureOut, setCreatureOut] = useState(false);
  const bodyCovered = canvasCovered && !pageLeaving && (veiled || !veilPage);
  asideRef.current = bodyCovered || walkingHome || creatureOut;
  /* The walk in takes the body this frame; the world lets its glow go down
     the settle curve rather than switching it off (`SimApi.settleOut`).
     Before paint, so no frame shows the creature with no light at all. */
  const walkingIn = principlesCrossing?.going === 'in';
  useLayoutEffect(() => { if (walkingIn) simApiRef.current?.settleOut(); }, [walkingIn]);
  useEffect(() => { if (!mouthOpen && recording.phase !== 'idle') void recording.stop(); }, [mouthOpen, recording.phase, recording.stop]);
  const [newInspirationRequested, setNewInspirationRequested] = useState(false);
  /** The one honest line: it did not keep. Never a modal, never a silence. */
  const [mouthNoteState, setMouthNoteState] = useState({ text: "", conflict: false });
  const mouthNote = mouthNoteState.text;
  /* A note is plain words unless it was said by `sayMouthProblem` below,
     which also remembers WHICH problem as a flag — the separate-draft offer
     answers that flag, never a comparison with translated text. */
  const setMouthNote = useCallback((text: string) => setMouthNoteState({ text, conflict: false }), []);
  /**
   * WHEN THE MOUTH HAS OUTGROWN THE QUICK LINE.
   *
   * Measured off the text itself rather than off the element's height,
   * because the two disagree at exactly the wrong moment: the height only
   * changes AFTER the face has already reflowed, so a threshold read from it
   * flickers on the character that crosses it. A count and a newline are
   * both known before paint.
   *
   * Deliberately generous. A tweet-length thought, a pasted link, a line of
   * quotation — all of those are things you say on the way past, and none of
   * them should summon a notepad. This is the length at which a single
   * tracked line stops being readable, not the length at which writing gets
   * serious.
   */
  const mouthLong = draft.length > 140 || draft.includes("\n");
  /* THE PAGE FACE NEEDS BOTH: long words AND the mouth open. The length
     alone decided it once, and the first saved draft proved that wrong — the
     draft SURVIVES the mouth closing (that is the whole point of the door),
     so a closed mouth holding a long draft wore the full-page sheet with
     nothing in it but the resting phrase, and the world was gone. Away is
     the world plus a phrase; the page exists only while you are writing. */
  const mouthPage = mouthOpen && mouthLong;

  /**
   * THE DIAL'S RIGHT-HAND END IS NOW, AND KEEPING SOMETHING HAPPENS NOW.
   *
   * It was fixed at the moment the archive loaded, so a memory kept ten
   * minutes into a session sat past the end of its own dial: scrub to the
   * right-hand end — which reads as "today" — and the newest thing you own
   * would fade out, because it did not exist yet at the time the rail
   * stopped. The end moves when something is kept.
   */
  const [clockMs, setClockMs] = useState(() => Date.now());
  /* THE LENS — a quiet filter over who kept a memory — was excised here while
     half-built. When it is rebuilt it fades and never removes: a filtered
     field that emptied itself would be lying about what is kept. */

  /**
   * THE TWELVE ELEMENTS THE CANVAS SIDE READS AND WRITES — see
   * `canvas/measured.ts` for the membership rule and why they are ref objects
   * rather than the elements themselves.
   *
   * They were twelve separate refs declared here. Nothing about the traffic
   * changed; what changed is that a block of this file's JSX can now be handed
   * ONE named seam instead of three anonymous handles, which is the thing that
   * was holding the ready field, the sky and the reading panel in the page.
   */
  const measured = useMeasured();
  const panelRef = useRef<HTMLDivElement>(null);
  /* the prose itself, so a long memory can be opened at its marked span */
  const panelTextRef = useRef<HTMLParagraphElement>(null);
  const mouthFieldRef = useRef<HTMLTextAreaElement | null>(null);
  /**
   * The memories kept in this session, as the seeds they were built from.
   * The sim rebuilds from these, so an effect re-run can never lose one.
   */
  const bornRef = useRef<BornSeed[]>([]);
  /** The dial's outer chrome. Measured, not guessed — see the resize path. */
  /* the way to the door, for the one case the world cannot answer itself */
  const navigate = useNavigate(), arrivedBy = useNavigationType();
  /* NO BROWSER HISTORY ENTRY FOR A SITTING (code review, 2026-11-29): the
     way out is Later, the creature, Escape and the platform's back; the
     browser's own Back behaves as it does on origin/dev.
     The sitting is the top layer when no page is open over it (nothing is
     being made, no list, no Principles, no open note) and no why panel. */
  const sittingOnTop = reviewing && !harvestWhy && !viewNavigation.view?.open && !viewNavigation.view?.compose && !viewNavigation.view?.conversationId && !viewNavigation.view?.note;
  /* Android's back and iOS's edge swipe leave the sitting as "Later" does,
     but only when the sitting is the top layer; a page over it, or the why
     panel, answers its own back alone. */
  useNativeBack(leaveReview, phase === 'ready' && sittingOnTop ? `${viewNavigation.href}#questions` : null);
  useNativeBack(() => setHarvestWhy(null), phase === 'ready' && reviewing && harvestWhy ? `${viewNavigation.href}#why` : null);
  /* The why panel belongs to its sitting: it never outlives it. */
  useEffect(() => { if (!reviewing && harvestWhy) setHarvestWhy(null); }, [reviewing, harvestWhy]);
  /* what actually went wrong, when it did — shown, not swallowed */
  const [failReason, setFailReason] = useState<string | null>(null);
  const dialRef = useRef<HTMLDivElement>(null);

  /** The dial's current time. Continuous → lives in a ref, never in state. */
  const TRef = useRef(Date.now());
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const ballsRef = useRef<{ list: Ball[]; byId: Map<string, Ball> } | null>(null);
  const paletteRef = useRef<Palette | null>(null);
  /* why the last goToWall did or did not move — dev diagnosis only */
  const lastGoRef = useRef<string>("never called");
  /**
   * Every signal's full detail, fetched in the background so that a tap has
   * nothing to wait for. The panel must appear ONCE AND WHOLE, so the only
   * way to make it appear quickly is to have the content already in hand.
   *
   * Served from cache for the whole session and never refreshed behind an
   * open panel: a silent mid-read swap is the exact thing this design forbids.
   * (So an inspiration edited elsewhere in the app during the same session
   * shows its old text here until a reload. Fine for the prototype.)
   */
  /** Read by the loop: a panel is occluding part of the field right now. */
  const panelOpenRef = useRef(false);
  const detailsRef = useRef<Map<string, InspirationDetail>>(new Map());
  const detailPendingRef = useRef<Map<string, Promise<InspirationDetail | null>>>(new Map());

  /* ---- rooms (v8): session caches that survive the sim effect's re-runs ---- */
  /* LEAVING RETURNS YOU TO THE DOOR YOU CAME IN BY (desktop audit,
     2026-12-27, SET-07). Sign out only ended the session, and the guard
     reads a signed-out visitor at "/" as a first arrival, so somebody who
     had just signed out met "Hello, I'm WAKA ... Get started". Settings'
     Sign out goes to the sign-in door, and the session ends as home leaves
     the screen: ended first, the guard would draw the first-run door for
     the frames before the address changed (the router's change is a
     transition; the session's end is not). */
  const signOutAsHomeLeaves = useRef(false);
  /* and something taken back that others still see is said first */
  const leaving = useLeaving(storageScope, locale);
  const authAtLeave = useRef(auth); authAtLeave.current = auth;
  /* It failed, so they are signed in: not left at a sign-in page that looks as if they were not. Home says so on its bar. */
  const backStillIn = useRef(() => {}); backStillIn.current = () => navigate('/', { replace: true });
  useEffect(() => () => { if (signOutAsHomeLeaves.current) void authAtLeave.current?.logout().catch(() => backStillIn.current()); }, []);

  /**
   * THE WORLD IS WHERE "WHOSE" IS DECIDED, AND IT SAYS SO OUT LOUD.
   *
   * The three views are routes and a route cannot see which wall a camera is
   * parked on, so without this you could stand on your agent's wall, open
   * Principles, and read your own. One writer and many readers, deliberately:
   * the wall is the truth here — it moves with the camera, with the back
   * button, with a link someone sent you — and the pages follow it rather
   * than keeping a second idea of the same fact. See `lib/standing`.
   */
  useEffect(() => {
    if (phase !== 'ready') return;
    publishStanding(
      auth?.account?.id,
      atWall.kind === 'agent' ? { id: atWall.id, name: atWall.name } : null,
    );
  }, [phase, atWall.kind, atWall.id, atWall.name, auth?.account?.id]);
  /* THE WORLD SPEAKS THE PROFILE'S LANGUAGE. One normalized value for this
     render, one ref for the closures the sim and the handlers hold across
     renders, and one stable `say` that always reads the ref — so a callback
     minted before a language change still speaks the language of the moment
     it fires. */
  /* ═══ THE TWO SETTINGS THE CORNER CARD HOLDS ═════════════════════════════
     Founder: "how do I kind of make it more of a drop down when I click on
     this settings icon rather than a new page."

     NO SAVE BUTTON, FOR THE REASON THE ARCHIVE'S NOTE ALREADY WORKED OUT:
     "the write is idempotent and already scoped to one row, the words are on
     screen the whole time, and leaving is the only exit — so the moment to
     commit is unambiguous and there is nothing for a button to disambiguate."
     All three hold for a display name in a card that closes on a press
     outside it.

     ON A TIMER HERE, THOUGH, AND NOT ON THE WAY OUT. The archive's note
     argues against keystroke-debounced writes, and it is right about a page
     you can leave by four different doors — but this card has no owned exit
     to hang a write on: it closes by a press on the scrim, by Escape, and by
     the gear. Three exits is how a save gets missed. A short pause in typing
     is a moment somebody can name ("I stopped typing"), which is the test
     that note actually sets.

     THE LANGUAGE WRITES IMMEDIATELY, because a `<select>` has no pause in it
     — the choice IS the commit. */
  /* ═══ WHETHER THE ARCHIVE HAS A NOTE OPEN IN IT ═══════════════════════
     Founder, of an opened saved inspiration: "the bottom bar should also
     change." The bar transforms while a NEW note is being written, and an
     opened saved note is the same page, so it transforms there too.

     ONE BOOLEAN, AND THE WORLD HOLDS NOTHING ELSE ABOUT IT. Which note is
     open is `SavesOverlay`'s business and stays there; what the dock needs
     is only whether to swap its middle slot for one the overlay can fill.
     See `NoteTools`, which fills it through a portal — ownership does not
     move, only the DOM does. */
  const [savedNoteOpen, setSavedNoteOpen] = useState(false);
  /* HOW TO LEAVE IT, HELD WHERE THE DOCK CAN REACH IT. Since the chevron
     went — founder: "I can just go to all the inspirations using the bottom
     panel" — pressing Inspirations IS the way out of an open note, and
     leaving commits what was typed. A ref rather than state: it is replaced
     on every keystroke (the closer captures the draft), and re-rendering
     the world for that would be a frame of work per character. */
  const closeSavedNote = useRef<(() => void) | null>(null);
  const savedNoteChanged = useCallback((close: (() => void) | null) => {
    closeSavedNote.current = close;
    setSavedNoteOpen(Boolean(close));
  }, []);
  /* ═══ EVERY WAY OUT OF A NOTE COMMITS IT ═══════════════════════════════
     Not only Inspirations. With no chevron on the page, all five of the
     bar's presses are exits from an open note, and four of them used to
     unmount the archive underneath it — which fires no autosave, because
     the autosave lives in the component being unmounted.

     THAT BUG PREDATES THE CHEVRON'S REMOVAL. Pressing Now from an edited
     note has always discarded it; the chevron merely gave people a path
     that did not. Removing the chevron is what made it the only path, so
     it is fixed here rather than noted.

     IT DOES NOT AWAIT. `leaveNote` fires the write and the navigation
     happens; the request completes whether or not this component is still
     mounted, and `leaveNote`'s own `mounted.current` guards keep it from
     writing state into a page that has gone. Awaiting would hold the bar
     unresponsive for the length of a round trip, which is the thing a
     bottom bar must never do. */
  /* ═══ AND IT IS FIXED ONCE, BECAUSE FIVE CALL SITES IS NOT A RULE ═════
     Everything above counted the BAR'S presses and stopped there, and the
     sentence at the top of this block — "every way out of a note commits it"
     — was false the day it was written. It was true of the five it had
     counted and false of the sixth, which nobody had to add a line of code
     for: `onClose` on `SavesOverlay` was `viewNavigation.closeOpen` with
     nothing in front of it, and `DialogSurface` answers Escape by calling
     exactly that. Probed: open a saved row, retype the words, press Escape —
     `updateInspiration` called zero times, and the edit gone.

     That is the one failure this product cannot have. The archive's own
     header already argues the point against a smaller version of it: it
     hands up `leaveNote` rather than a boolean because handing up a boolean
     "would have been the version of this that silently discards edits". The
     discard happened anyway, one layer further out, through the exit nobody
     wrote.

     SO THE COMMIT MOVES INTO THE EXIT RATHER THAN IN FRONT OF IT. `leaveOpen`
     is what every overlay and every key handler closes through now. A rule
     enforced by remembering to call something at five sites is a rule that
     will be broken at the sixth — it already was — and the seventh overlay
     added to this file gets the commit without anybody noticing there was
     something to get.

     IT IS A NO-OP EVERYWHERE BUT ONE, which is why routing ALL of them
     through it costs nothing. `closeSavedNote` is only ever registered by
     `SavesOverlay`; the claims room, the principles room and the chats list
     have no note to commit, so for them `leaveOpen` is `closeOpen` with a
     dead call in front of it. Asking each caller whether it is the archive
     would be the five-site rule again in a condition's clothing.

     AT MOST ONCE PER CLOSER, and this is what makes the history listener
     below safe rather than a second write. `leaveNote` is rebuilt on every
     keystroke — the archive's own effect re-registers it for exactly that
     reason — so a closer identity names one note at one set of words, and
     committing the same one twice can only be a duplicate. A failed write
     re-renders and hands up a fresh closer, so a retry is still possible;
     that is the case this guard must not break and the reason it compares
     identity rather than setting a flag.

     AND IT IS NOT PROVEN BY A TEST, which is worth saying plainly rather
     than leaving for someone to discover by deleting it. Escape commits and
     then closes, and the close is `navigate(-1)`, so in a browser the pop
     can land while the `updateInspiration` this function started is still
     in flight — closer unchanged, `saving` still false in that closure, and
     a second POST of the same words. `leaving-a-note.test.tsx` cannot
     produce that ordering: `MemoryRouter` raises no pop at all, so the
     event has to be dispatched by hand, and by then the awaited write has
     resolved and the archive has re-registered `null`. Removing this guard
     leaves that suite green. It stays because a duplicate write is exactly
     the thing a surface whose whole claim is "we kept what you wrote"
     cannot afford to do quietly, and because it costs one comparison. */
  const committedNote = useRef<(() => void) | null>(null);
  const commitOpenNote = useCallback(() => {
    const close = closeSavedNote.current;
    if (!close || close === committedNote.current) return;
    committedNote.current = close;
    close();
  }, []);
  /** Leaving whatever is held up over the world, committing it on the way. */
  const leaveOpen = useCallback(() => {
    commitOpenNote();
    viewNavigationRef.current.closeOpen();
  }, [commitOpenNote]);
  /* ═══ AND THE BROWSER'S OWN BACK, WHICH NO HANDLER CAN SEE ════════════
     `closeOpen` IS a history step — that is the property it was chosen for,
     "the browser's own Back keeps agreeing with Escape and with the close" —
     so Back out of an open note lands in the same place by the same route
     and, before this, with the same loss. There is nothing to put `leaveOpen`
     in front of: the pop arrives from outside React entirely, the address
     changes, the archive unmounts, and the autosave that lives inside the
     unmounting component never runs.

     THE PRESS IS HEARD RATHER THAN INTERCEPTED. A `beforeunload`-style
     confirm was rejected outright: it asks a person to approve keeping their
     own words, on a product whose claim is that it keeps them. `popstate`
     fires with the note still mounted and its closer still registered, so
     the commit simply happens and the navigation proceeds — nothing to
     dismiss, nothing to decide.

     `closeOpen`'s own `navigate(-1)` raises this event too, which is the
     duplicate the identity guard above exists for. */
  /* WHICH ENTRY A POP LEFT, until the router has landed on the next one.
     The router commits a popped location later, inside a transition, so
     for a moment after a Back the rendered address still names the note the
     person just left. A note let go of in that moment was let go of BY the
     pop, and must not be "closed on screen" a second time — that would step
     back again and skip the list (seen in Chromium and WebKit). */
  const poppedFrom = useRef<string | null>(null);
  useEffect(() => { poppedFrom.current = null; }, [viewNavigation.key]);
  useEffect(() => {
    /* Out of a page that lay over it: the inspiration is still open under it. */
    const popped = () => { if (overHere.open) return; poppedFrom.current = viewNavigationRef.current.key; commitOpenNote(); };
    window.addEventListener("popstate", popped);
    return () => window.removeEventListener("popstate", popped);
  }, [commitOpenNote]);
  /* ═══ THE OPEN NOTE IS AN ADDRESS NOW (`?open=saves&note=<id>`) ═══════
     So Back from a note pops to the archive's list and the next Back leaves
     the archive — the router's ordinary history, with no entry of our own
     (`docs/plans/back-from-layers.md`). Opening pushes the note's address;
     closing on screen returns through it; a note the archive does not hold
     is dropped from the address in place.

     LEAVING THE ADDRESS COMMITS THE NOTE, by whatever route it was left.
     The pop listener above hears a browser Back first; this hears the rest
     (a router traversal that raised no `popstate`, a replace) — and the
     identity guard in `commitOpenNote` makes the two one write. */
  const noteInAddress = viewNavigation.view?.open === 'saves' ? viewNavigation.view.note : null;
  useEffect(() => { if (!noteInAddress) commitOpenNote(); }, [noteInAddress, commitOpenNote]);
  const noteAddressChanged = useCallback((change: 'open' | 'close' | 'missing', id: string) => {
    const nav = viewNavigationRef.current;
    if (nav.view?.open !== 'saves') return;
    if (change === 'open') { if (nav.view.note !== id) nav.write({ ...nav.view, note: id }); }
    else if (nav.view.note === id && poppedFrom.current !== nav.key) {
      /* Both are the note leaving its address onto the list: a step back
         when the list is the entry beneath (so a deleted note's repair
         never leaves the list twice in history), a replace otherwise. */
      nav.closeNote(change === 'missing');
    }
  }, []);
  /* The field shows what you typed while you are typing and the account's
     own name the rest of the time, so another tab renaming you is not
     overwritten by a stale field — and nothing is held here that the
     session does not already own. */
  const accountName = auth?.profile?.name ?? '';
  /* TWO BUSY FLAGS, ONE QUEUE — the ordering rules are `useSettingsWrites`'s
     and are tested there. One `busy` used to cover both writes and disabled
     both controls, so the name field went inert the moment its own autosave
     fired, mid-word. The name write locks nothing (it is only announced as
     busy); the language write locks only the language.
     `preferredLocale` RIDES ALONG ON A NAME WRITE BECAUSE THE WRITE IS A
     REPLACE, not a patch: `UpdateProfileInput` requires both. The hook
     sends the language wanted at the moment of sending, so a name write
     queued behind a language change cannot put the old language back. */
  const settingsWrites = useSettingsWrites({
    scope: storageScope,
    owner: auth?.profile?.id ?? '',
    accountName,
    locale,
    updateName: (name, preferredLocale, as) => auth ? auth.updateProfile({ name, preferredLocale }, as).then(viewer => viewer.profile?.name) : Promise.resolve(undefined),
    updateLocale: (next, as) => auth ? auth.updatePreferredLocale(next, as) : Promise.resolve(),
    settleMs: NAME_SETTLE_MS,
  });
  /* TRASH AND BRINGING IN ARE PAGES OF SETTINGS (founder, 2026-12-28: "Some
     of these are dead ends"). Trash closed Settings and raised the saves
     sheet, then reopened Settings on the way out; bringing in closed Settings
     and asked the creature to ask, behind anything else the bubble had to
     say. Neither leaves Settings now (`settingsDoors`, below). */
  /* The import ask, tapped past for this visit (see `creatureSpeaks`). */
  const [importSetAside, setImportSetAside] = useState(false);
  const askToImportRef = useRef(false);
  const passLineRef = useRef<(() => void) | null>(null), lineTurned = useRef(() => {});
  /* Only with nothing saved does a tap move past it (founder's case). */
  const noneSavedRef = useRef(false);
  const settingsCard = auth ? {
    name: settingsWrites.name,
    nameBusy: settingsWrites.nameBusy,
    localeBusy: settingsWrites.localeBusy,
    failed: settingsWrites.failed,
    said: settingsWrites.said,
    onName: settingsWrites.onName,
    onLocale: settingsWrites.onLocale,
    activeProfileId: memoryScope?.profileId,
    /* ═══ THE PUBLIC PAGE IS NO LONGER OFFERED ════════════════════════
       Founder: "everything regarding public and private should also not be
       a thing in this new experience."

       WHAT WAS HERE: the handle and the two switches the settings panel's
       public group read and wrote, lifted from the session so the panel did
       not fetch a second copy of something `auth.profile` already carried.
       That group is gone, and this object had exactly one consumer.

       THE DATA IS NOT GONE AND THAT IS DELIBERATE. `profiles.public_handle`
       and the two flags are untouched, as is the merge in
       `PATCH /auth/me/profile` that stops a rename clearing them — a
       security review tested that merge specifically and those tests stand.
       A handle is a name somebody chose and may have shared; it exists in
       one column and nowhere else. Closing the door is reversible in one
       file, dropping the column is not, and with no writer left nothing new
       can accumulate. Deleting the columns is a separate, explicit
       instruction nobody has given. */
    onDeleteAccount: async (currentPassword?: string) => {
      /* THE ONE IRREVERSIBLE ACT. The panel asks twice before it reaches
         here, and for the password where there is one; this does not ask
         again, and it does not catch — a failed delete must surface (the
         panel says it) rather than look like a quiet success. */
      await deleteAccount(currentPassword);
      if (storageScope) await forgetWaitingSaves(storageScope).catch(() => undefined);
      await auth.logout().catch(() => undefined);
      forgetSignedInHere();
      navigate('/login', { replace: true });
    },
  } : null;


  const localeRef = useRef(locale);
  localeRef.current = locale;
  const say = useCallback((key: MessageKey) => t(localeRef.current, key), []);
  /* "Later", the quiet last answer in a sitting's bubble (2026-12-27). */
  const sittingLater = useMemo(() => ({ label: t(locale, 'worldReviewLater'), onLater: () => {
    /* The one on screen, in the order they are asked; it is not asked again today (`put-off`). */
    const id = (harvestQueue[0] ?? claimQueueRef.current[0])?.id;
    if (id) { putOff(storageScope?.profileId, id);
      setHarvestQueue(rows => rows.filter(row => row.id !== id)); setClaimQueue(rows => rows.filter(row => row.id !== id)); }
    setPutOffHere(true);
    /* It was the first line, so there was none of WAKA's to go back to. Now there is. */
    if (asksFirst && !reviewing) { setPromptChoice({ scope: promptScope, kind: 'reading' }); return; }
    if (reviewing) leaveReview(); else creatureSpeaks('reading'); } }), [asksFirst, promptScope, locale, leaveReview, reviewing, creatureSpeaks, harvestQueue, storageScope?.profileId]);
  /* ═══ THE ACTIVITY LINE IS SAID ONCE, IN ITS FINAL WORDS (founder law:
     "the world never moves unless the user moved it"; 2026-12-26) ═══ Its
     words come from a request. Until it answers nothing is drawn; the line wells
     up once, already saying what it will keep saying. The bubble stands outside
     the flow, so nothing shifts when it arrives. */
  /** The bubble is about the newest save: "Saved" and its wait, or what it came to. */
  const savedUp = charSay === say('worldBubbleKept') || !charSay && companionPrompt.startsWith('kept:');
  /* Danger ends what WAKA was saying, too, but for what it says of a save. */
  const endsSaying = saysHere && charSay !== '' && !savedUp && !waitsSaid;
  useEffect(() => { if (endsSaying) setCharSay(''); }, [endsSaying, setCharSay]);
  const companionLine = savedUp ? say('worldBubbleKept') : charSay;
  /** Says a draft problem on the composer, and flags the one problem that
      offers a separate draft: this draft changed in another tab. */
  const sayMouthProblem = useCallback((key: MessageKey) =>
    setMouthNoteState({ text: say(key), conflict: key === 'worldDraftChangedElsewhere' }), [say]);
  /* ═══ IT STATES THE FACT; THE ACTION CARRIES THE VERB ═════════════════
     Founder, with "No top of mind formed yet. Add more inspirations." sitting
     above a button reading "Add an inspiration": "it's duplicative."

     It was, and the duplication arrived honestly: the second sentence is
     the founder's own earlier wording — "this should say no top of mind
     formed yet, add more inspirations" — written when the bubble had no
     action and the sentence had to carry the instruction itself. Giving
     every bubble a named act made the instruction the button's job and
     left the sentence saying it twice.

     SO THE DIVISION IS NOW EXPLICIT, and it is the one to keep: what the
     creature SAYS is a fact about where you are, and what it OFFERS is the
     verb. The empty line went the same way for the same reason — "Keep
     something you want to come back to" is an instruction, and "Add an
     inspiration" was sitting underneath it.

     AND IT IS THE WALL'S OWN SENTENCE, not one sentence for both. Your wall
     says what it is waiting for — something kept, or a pattern to recur in
     what you have kept — and an agent says it has formed nothing. The poster
     chose between exactly these; the bubble is the poster's new seat, so it
     makes the same choice from the same facts rather than a simpler one. */
  /* `restingWord` itself is declared below `wallChromeNow`, which its agent
     half reads (code review round 3, 2026-10-16). */

  /* The self wall's NAME is canon ("Me" — it also mints the /w/me address);
     what a person reads is the catalog's word for it. User-given names —
     agents, rooms — render as given. */
  /* `wallName` went with the list it labelled: the corner is a two-state
     switch now and names its two sides itself, in words chosen for a person
     ("me", "my agent") rather than from the wall's stored name. */
  /**
   * WHO IS ASKING — and offline, which invented person is.
   *
   * Signed out there is no profile, and every derivation that asks "is this
   * one mine?" then answered no about all of them: scene membership matches a
   * room's ground against this id, so all four fixture rooms stood empty. The
   * fixture names the member it calls "You" (`viewerProfileId`), and it is
   * only ever written on the offline path — a real session always wins here,
   * and outside dev there is no fixture to hand one over.
   */
  const offlineViewerRef = useRef<string | null>(null);
  const viewerIdRef = useRef<string | null>(null);
  viewerIdRef.current = auth?.profile?.id ?? offlineViewerRef.current;
  /* ═══ THE NINE SPLINTS ARE OUT (2026-10-15) ═══════════════════════════
     `members` / `setMembers` / `membersRef` (a room's member lists, where the
     sim could read them, for the company it drew behind your companion),
     `openGroupMemberRef`, `hueByOwnerRef` (the map a room's legend decoded,
     written by the loop at the one place the orbs were tinted so a name and
     its orbs could not disagree), `groupsRef`, `loadGroupRef`, `pushWokenRef`,
     `groupCacheRef`, `groupFieldRef`, `groupBallsRef` and `groupVisitedRef`.

     EVERY ONE OF THEM CARRIED THE SAME SENTENCE, which is the thing to read
     before writing another: "this survives because `canvas/simulation.ts`
     declares it required and that file may not be edited from here." They
     were not state, and they were not even unused state — they were an empty
     container, a no-op function or a write-only map, wired into a frame loop
     so a type would check across a boundary nobody could cross that day.
     Stopping at a green build was the right call then and this is the other
     half of it. When a removal has to stop mid-way, the splints are the
     deliverable: each one named what it was, who held it up, and what event
     would release it, and that is what made this pass a deletion rather than
     an investigation. */

  /**
   * THE WALLS, LEFT TO RIGHT — agents, then you.
   *
   * Column numbers are signed and the owner keeps the origin, so camX stays
   * zero at home and every existing piece of travel arithmetic is unchanged.
   * Newest agent nearest you: the axis grows outward from where you stand.
   *
   * ROOMS WERE THE POSITIVE COLUMNS and this is where they entered the world
   * — `groups.forEach` pushing one wall per room, newest nearest you. With
   * them gone the axis has no positive side, so a person with no agent has
   * `walls.length === 1` and `canvas/simulation.ts` refuses lateral travel
   * outright, which is the honest answer for a world with one place in it.
   */
  const walls = useMemo<Space[]>(() => [{ kind: 'self', id: '', name: SELF_WALL_NAME, col: 0 }], []);
  const conversationScope = storageScope;
  /* ═══ NO "PAST CHATS" ON A FIRST CHAT (founder, 2026-11-10) ═══════════════
     The ids of this profile's chats, read when a chat opens, so its header
     offers Past chats only when there is another chat to go to. Unknown
     (still reading) draws nothing; a failed read offers it, so a network
     blip never hides the way to your history. */
  const chatOpenId = viewNavigation.view?.conversationId ?? null;
  const chatProfileId = conversationScope?.profileId ?? null;
  const [chatIds, setChatIds] = useState<{ profile: string; ids: string[] | 'failed' } | null>(null);
  useEffect(() => {
    if (!chatOpenId || !chatProfileId) return;
    const abort = new AbortController();
    /* Two are enough to know there is one that is not this one. */
    listConversations(chatProfileId, abort.signal, '', { limit: 2 })
      .then(body => setChatIds({ profile: chatProfileId, ids: body.conversations.map(row => row.id) }))
      .catch(() => { if (!abort.signal.aborted) setChatIds({ profile: chatProfileId, ids: 'failed' }); });
    return () => abort.abort();
  }, [chatOpenId, chatProfileId]);
  const hasOtherChats = (current: string | null) => chatIds?.profile === chatProfileId
    && (chatIds.ids === 'failed' || chatIds.ids.some(id => id !== current));
  const listViews = useProfileListViews(conversationScope);
  const conversationProfile = { name: auth?.profile?.name ?? say('worldWallMe'), type: 'human' as const };
  const canWriteHere = true;
  const wallsRef = useRef<Space[]>([]);
  wallsRef.current = walls;
  const agentsRef = useRef<AgentBundle[]>([]);
  agentsRef.current = agents ?? [];
  /**
   * What each wall's claim rests on: wall key → its provenance. The field is
   * one field, so this is not a set of memories per wall — it is which of the
   * SAME memories that wall's ambition was built from, and therefore which
   * ones rise into its peek row.
   */
  const wallProvRef = useRef<Map<string, Provenance>>(new Map());
  /* ═══ THE ROOM CACHES ARE GONE, AND FOUR OF THEM ARE SPLINTS ═══════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     What stood here: the permission-checked snapshot cache and its in-flight
     map, its lease timers and its alive flag, the per-room chrome, the
     per-room ground and the remainder the server's ceiling held back, the
     room's own becoming (the chain of boards with their reasons, and the
     door's ledger of arrivals and departures), the historical boards keyed
     `groupId:version` with their own tokens so an invalidated read could not
     land late, and the two ticks that told React any of it had changed.

     FOUR REFS SURVIVED THIS CUT, EMPTY AND ONLY FOR THE COMPILER —
     `groupCacheRef`, `groupFieldRef`, `groupBallsRef`, `groupVisitedRef` —
     and they came out on 2026-10-15 with the loop's group branches. See the
     splint tombstone above the walls for what all nine of them were. */
  /**
   * IS THE RAIL SHOWING? (founder, 2026-08-25: "i don't want the line to
   * always be there. can we have a button called timeline and when user
   * hovers on it, the line and the draggable circle only show then?")
   *
   * Time is the one axis that applies to every wall at once, so it earns a
   * permanent place at the bottom edge — but a rail and a handle drawn across
   * the full width, at rest, on every screen, is a control shouting while
   * nothing is being wound. The word is what rests there now; the instrument
   * arrives when you reach for it.
   *
   * A BUTTON AND NOT ONLY A HOVER. Hover is what was asked for and it is
   * right on a pointer, but it does not exist on a phone — and this codebase
   * has shipped three controls that were dead on touch for exactly that
   * reason. Pressing the word opens the rail; hovering opens it too.
   */
  /**
   * AN AGENT'S CREDENTIALS, NOW THAT THEY HAVE AN ADDRESS HERE.
   *
   * `createAgentKey` / `fetchAgentKeys` / `revokeAgentKey` lived only on the
   * flat `/agents` screen. They are three of the twelve verbs
   * `one-product-one-system.md` counted as missing from the world, and the
   * first three to come home.
   *
   * Keys are fetched WHEN THE SHEET OPENS rather than on boot: this is the
   * only surface that reads them, most sessions never open it, and a list of
   * credentials is not something to hold in memory on the chance somebody
   * asks. `minted` holds the one response that carries a secret, and nothing
   * writes it to storage — see the sheet for why that sentence matters.
   */
  /* `agentKeys`, `minted`, `revoking` and `keysBusy` are gone with the panel
     that was their only reader — see the tombstone at the mount site. */
  /**
   * THE DATES OPEN UNDER A PRESS, AND UNDER A HOVER.
   *
   * Founder, 2026-08-30: "when clicking on now, just show the major dates" —
   * and a `timeNear` that had opened the rail on hover came out with the
   * slider, because it also CLOSED on leaving the word. That is right for a
   * hairline you reach toward and wrong for a menu you have to travel to: the
   * pointer must leave the word to reach the list, and the list went with it.
   *
   * Founder, 2026-09-08: "when I hover on now, the text list should appear."
   * Both are satisfied by keeping the half that was wrong out of it. Hovering
   * OPENS; nothing closes on leaving. The ways out are unchanged and there
   * are three — press the word again, press anywhere that is not the rail, or
   * pick a date — so the list can never be stranded out of reach, which was
   * the whole objection in 2026-08-30.
   *
   * ONE STATE STILL, and the hover is gated on a mouse. A tap fires
   * `pointerenter` too, so an ungated hover would open the list on
   * `pointerdown` and the click that follows would toggle it straight shut —
   * the word would stop working on a phone entirely.
   *
   * AND THE PRESS AFTER THE HOVER KEEPS IT OPEN, which the first cut of this
   * got wrong. A mouse arriving opens the list, and then the most natural
   * thing anybody does — click the word you are already looking at — toggled
   * it straight back shut. Found by pressing it the way Playwright does:
   * `click()` moves the pointer first, so `.jar-when` opened on the move and
   * closed on the press, and four walks that reach the dates through that
   * word (`the-timeline`, `first-sixty`, `nothing-invisible`) were left
   * photographing a surface that was not there. A person hovering and then
   * pressing means "yes, this one", never "take it away".
   *
   * So the press toggles from the state the word was in BEFORE the pointer
   * arrived: `timeHovered` remembers that the hover is what opened it, the
   * first press spends that memory and leaves the list up, and the next press
   * closes it. Every way out survives — press the word again, press anywhere
   * that is not the rail, or pick a date.
   */
  const [timeOpen, setTimeOpen] = useState(false);
  /** whether the hover, rather than a press, is what put the list up */
  const timeHovered = useRef(false);

  /**
   * THE RAIL GOES AWAY WHEN YOU LOOK AWAY (founder, 2026-08-27: "timeline line
   * should disappear if clicked outside of it").
   *
   * Pressing the word opened the rail and only pressing the word again closed
   * it, so an instrument summoned for one glance stayed up over the world
   * until you remembered to dismiss it — and the thing it hangs beside is the
   * wall you are trying to read.
   *
   * A press anywhere that is not the rail or its own word is that dismissal.
   * `pointerdown` and not `click`, so the rail is gone before whatever the
   * press was actually for happens; capture phase, so a handler that stops
   * propagation cannot leave it stranded. A scrub in flight is never
   * interrupted: the pointer is on the rail then, and it says so.
   */
  useEffect(() => {
    if (!timeOpen) return undefined;
    const away = (e: PointerEvent) => {
      const at = e.target as Element | null;
      if (!at) return;
      if (at.closest?.(".jar-dial") || at.closest?.(".jar-when")) return;
      setTimeOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [timeOpen]);

  /* ═══ `loadGroup` AND THE WHOLE SHARED-READ MACHINERY ARE GONE ═════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     This was the largest single thing rooms owned in this file, and it was
     not a fetch — it was a LEASE. Four requests in parallel (the board, the
     wall of shared statements, the open proposals, the pooled ground), raced
     against a thirty-second deadline, written into a cache under a token,
     and then swept: `GROUP_READ_TTL_MS` expired the snapshot even when its
     version had not changed, because a shared read is permission-sensitive
     and a version number cannot tell you that access was revoked. On
     expiry, on a failed verification, or on a restriction appearing in a
     re-read, `clearGroupDisplay` tore down everything derived from it —
     chrome, ground, wall signals, the poster's memory of what it last said,
     the open panel, the selection — and `clearGroupHistory` aborted every
     in-flight historical board read for that room and dropped the versions
     it had already resolved.

     THE RULE IN IT THAT SHOULD SURVIVE ROOMS: a read somebody else's
     permission governs may not be cached by version alone. Nothing left in
     this product reads across an account boundary, so nothing left needs
     this — and if something ever does, the shape is here in the history
     rather than having to be rediscovered.

     `loadGroupRef` remained as a no-op while `canvas/simulation.ts` still
     declared it required, calling it as travel toward a room began. There
     were no rooms to travel to; it came out with the loop's group branches
     on 2026-10-15. */

  /**
   * THE GROUND AN ARRIVAL FINDS IS CURRENT. An agent's memories change while
   * nobody is looking — its machine keeps through a key, on its own clock —
   * and a wall poured once at mount goes quietly stale (founder, 2026-08-29:
   * six keeps in the archive, an empty wall on screen). One in-flight guard
   * per agent; a failed refresh keeps the last good ground rather than
   * blanking a wall that was honest a second ago.
   */
  const personalFieldDemand = useRef(false);
  personalFieldDemand.current = inField && atWall.kind === 'self' && !viewNavigation.view?.open;
  useEffect(() => {
    if (personalFieldDemand.current && fieldLoading && !fieldFailed && !offlineRef.current) retryFieldRef.current?.();
  }, [inField, atWall.kind, viewNavigation.view?.open, fieldLoading, fieldFailed]);

  const pushArrived = useCallback((w: Space) => {
    setAtWall((prev) => (prev.kind === w.kind && prev.id === w.id && prev.name === w.name && prev.col === w.col ? prev : w));
  }, []);
  const pushArrivedRef = useRef(pushArrived);
  pushArrivedRef.current = pushArrived;
  /** The world came to rest on `wall`, wherever it stopped: its first load,
      if one is waiting, lands. Only from the loop that is running — a loop
      being torn down for a rebuild is not the world any more. */
  // The route-restoration bridge below handles initial links and every POP,
  // not a one-shot latch tied to the first wall name.

  /* `pushWoken` AND `wokenGroups` ARE GONE. The loop pushed a room id the
     first time that room's orbs poured — "its words exist now, whole" — and
     four memos depended on the set so that a room's poster appeared the
     moment its board was KNOWN rather than at whatever render happened next.
     `pushWokenRef` survived as a no-op while `canvas/simulation.ts` still
     declared it required; it came out with that file's group branches on
     2026-10-15. */

  /* ---------------- data: all four fetches in parallel ---------------- */
  useEffect(() => {
    let dead = false;
    let readingRequest: { controller: AbortController; timeout: number } | null = null;
    /**
     * ONE SOURCE OR THE OTHER, DECIDED BY THE ARCHIVE FETCH ALONE.
     *
     * The archive is the spine — it is what the field, the peek row and the
     * dial are all made of — so its answer decides which world this is. When
     * it fails, the fixture REPLACES every part of the page at once, and the
     * flag goes up before any other fetch can land: a request still in flight
     * finds `offlineRef` already set and drops what it came back with. That is
     * the no-merge rule, enforced at the only four places state is written.
     */
    const goOffline = (layout: OfflineHome) => {
      offlineRef.current = true;
      /* before anything reads it: the rooms below are built against this id */
      offlineViewerRef.current = layout.viewerProfileId;
      setOffline(true);
      setNotes(layout.notes);
      setSignals(layout.signals);
      setCitations(layout.citations);
      setTopOfMind(null);
      latestReadingRef.current = null;
      /* THE FIXTURE'S FOUR ROOMS ARE GONE (founder, 2026-10-12: "방 없애").
         It built one room with only you, one with you and an agent, one of
         people and one of machines, each with a pooled ground, so that the
         per-member hues, the legend, the pixelated agent memories, the
         machine hand and the crossing quantization could all be LOOKED AT
         without a session. That argument was sound and is the reason the
         fixture exists at all — "every one of those shipped unobserved, and
         several shipped broken" — but the four rooms described a capability
         this product no longer has, and a fixture that invents a feature is
         worse than one that is small. What it still describes: your own
         wall, whole. */
      setAdopted(layout.adopted);
      setProvenance(layout.provenance);
      setInspirations(layout.inspirations);
      setPhase("ready");
    };
    /* LAYER 1 — the field. The archive is the spine, so its answer alone
       decides whether this is the real layout or the fixture. */
    const controller=new AbortController();let firstShown=false;
    const readInitialField=async(full:boolean)=>{
      for(let attempt=0;attempt<3;attempt++){
        const sourceRead=sourceListMutationRef.current;
        const field=await loadInspirations(undefined,{scope:storageScope??undefined,signal:controller.signal,...(!full?{page:{limit:HOME_FIRST_PAGE}}:{}),onFirstPage:first=>{
          if(firstShown||dead||controller.signal.aborted||sourceRead!==sourceListMutationRef.current)return;firstShown=true;
          // Rank/crowding depend on the complete field. Ready chrome and the
          // companion first, but never paint 200 orbs then reshuffle them.
          if(first.short){setInspirations([]);setFieldBeyond(first.total);setFieldLoading(true);}
          else{setInspirations(first.inspirations);setFieldBeyond(beyondOf(first));}
          setPhase('ready');
        }});
        if(sourceRead===sourceListMutationRef.current)return field;
      }
      throw new Error('The archive changed while opening. Try again.');
    };
    let fieldPending = false;
    let fullFieldRequested = false;
    let refreshQueued = false;
    const readField = (full: boolean) => {
      if(dead||fieldPending||controller.signal.aborted)return;
      fieldPending = true;
      fullFieldRequested ||= full;
      setFieldFailed(false);
      if(firstShown)setFieldLoading(true);
      void readInitialField(full)
      .then((field) => {
        if (dead || offlineRef.current || controller.signal.aborted) return;
        setInspirations(field.inspirations);
        setFieldBeyond(beyondOf(field));
        setFieldLoading(!full && field.short);
        setFieldFailed(false);
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (dead||controller.signal.aborted) return;
        /* NOT SIGNED IN IS NOT A FAILURE.
           A 401 landed in the same branch as a dead network, so a production
           build — where there is no dev fixture to fall back to — met a
           signed-out visitor with "Waka could not be poured — reload to try
           again". Reloading can never fix not being signed in, so the one
           instruction on screen was guaranteed to fail, forever. It is a
           door, not an error: go to the door. */
        const layout = import.meta.env.DEV && !storageScope ? offlineHome() : null;
        /* NOT SIGNED IN IS NOT A FAILURE — but in dev it is an OPPORTUNITY.
           A 401 used to land in the same branch as a dead network, so a
           production build met a signed-out visitor with "reload to try
           again", an instruction that can never work. It goes to the door.

           In dev, where a fixture exists, the fixture wins instead: that is
           the only way the whole layout — every wall, every room, the hues,
           the legend — can be LOOKED AT without a session, which is what it
           is for. `offlineHome()` is null outside a dev build, so a real
           visitor still gets the door.

           That sentence was FALSE for a while and this is the line it was
           false at: the fixture asked `showsDebug()`, which also honours
           VITE_SHOW_INTERNAL, so a production build made with that flag
           answered a real visitor's 401 with two dozen invented memories
           painted as their own world. It now asks `inventedDataAllowed()`,
           which is DEV alone. */
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          if (firstShown||!layout) {
            navigate("/login", { replace: true });
            return;
          }
          goOffline(layout);
          return;
        }
        // Home is already usable. A later archive page failing must not
        // replace it (or an open Capture draft) with a failure/fixture world.
        if(firstShown){setFieldLoading(false);setFieldFailed(true);return;}
        /* outside dev there is no fixture and never was: the page says what
           it has always said when the archive cannot be reached */
        if (!layout) {
          /* AND IT SAYS WHY. "Reload to try again" was the entire failure
             report — the one screen a person meets when the product breaks,
             and it named neither what broke nor anything they could act on.
             The reason goes to the console for whoever is debugging, and the
             human-readable half goes on screen. */
          console.error("[waka] the field could not be poured:", err);
          /* THE SAME WORDS THE WORLD USES. This built its own sentence from
             `${err.status} — ${err.message}`, which printed "0 — …" at a
             person when the connection was dead — a status code as prose, on
             the one screen somebody meets when nothing works at all. */
          setFailReason(whyOf(err, localeRef.current));
          setPhase("failed");
          return;
        }
        goOffline(layout);
      }).finally(() => {
        fieldPending = false;
        if (!dead && refreshQueued) {
          refreshQueued = false;
          retryFieldRef.current?.('refresh');
        }
      });
    };
    retryFieldRef.current = (mode) => {
      if (mode === 'refresh' && fieldPending) {
        refreshQueued = true;
        return;
      }
      // Refresh the count without walking older pages solely to update it.
      readField(mode !== 'refresh' || fullFieldRequested || personalFieldDemand.current);
    };
    readField(false);
    /* LAYER 2 — the sky. Patterns, and then in the background what each of
       them rests on: the citation index the field reads its meaning from and
       the orbit draws its satellites from. One request per pattern, off the
       critical path, so nothing overhead delays the pour below.

       Retired signals are kept. Nothing that exists pops out of existence —
       a pattern that lost its evidence sinks and cools, it is not deleted. */
    readSkyRef
      .current()
      .catch(() => {
        /* an empty sky is a real state: nothing has been distilled yet */
        if (!dead && !offlineRef.current) { setSignals(was => was ?? []); setSignalsFailed(true); }
      });
    /* LAYER 3 — headquarters. Exactly one artifact per profile, so this is a
       single object and null is a real state rather than an error. */
    const readInitialReading = () => {
      if (dead || offlineRef.current || readingRequest) return;
      setReadingLoadPhase("loading");
      const request = { controller: new AbortController(), timeout: 0 };
      readingRequest = request;
      request.timeout = window.setTimeout(() => {
        request.controller.abort();
        if (readingRequest !== request) return;
        readingRequest = null;
        if (!dead && !offlineRef.current) setReadingLoadPhase(current => current === "ready" ? current : "failed");
      }, 15_000);
      void loadPersonalReading(request.controller.signal)
        .then((tom) => {
          if (dead || offlineRef.current || request.controller.signal.aborted) return;
          if (absorbBoard(tom)) setProvenance(new Map());
        })
        .catch(() => {
          if (!dead && !offlineRef.current && !request.controller.signal.aborted)
            setReadingLoadPhase(current => current === "ready" ? current : "failed");
        })
        .finally(() => {
          window.clearTimeout(request.timeout);
          if (readingRequest === request) readingRequest = null;
        });
    };
    retryReadingLoadRef.current = readInitialReading;
    readInitialReading();
    /* THE ROOMS WERE THE COLUMNS TO THE RIGHT, and `GET /groups` filled
       them, newest first. Gone, with the route (founder, 2026-10-12: "방
       없애"). The canon's privacy line is the thing to carry forward out of
       this block: a room was a WALL OF STATEMENTS — members shared signals,
       never inspirations — so what hung there was other people's signals
       with their names on them, and the raw memories behind them never left
       the account they were saved in. That is why a room's orbit could say
       WHO fed an entry and never WHICH memory did. */
    return () => {
      dead = true;
      controller.abort();
      retryFieldRef.current=null;
      readingRequest?.controller.abort();
      if (readingRequest) window.clearTimeout(readingRequest.timeout);
      readingRequest = null;
      retryReadingLoadRef.current = () => {};
    };
  }, []);
  /* HOME COMES BACK BY ITSELF (2026-12-29). With the network gone for a
     moment as it opened, it stood on "Try again" with the network back. The
     failure stays up, unmoved, until there is a home to show. */
  useAgainByItself(phase === "failed" || (phase === "ready" && !offline && (fieldFailed || signalsFailed || readingLoadPhase === "failed")), () => {
    if (phase === "failed" || fieldFailed) retryFieldRef.current?.();
    if (phase === "failed" || signalsFailed) void readSkyRef.current().catch(() => undefined);
    if (readingLoadPhase !== "ready") retryReadingLoadRef.current();
  });

  /**
   * THE WORLD RE-READS ITSELF WHEN YOU COME BACK TO IT.
   *
   * Everything above the field was a photograph taken when the page opened.
   * The field, the sky and the agents' walls are each fetched once, inside an
   * effect that closes `}, []`, and there was no interval, no refetch after a
   * write, and no listener anywhere in the client that would go and look
   * again. Since signals are derived and the board is synthesised by
   * BACKGROUND JOBS, the answer to anything you kept was guaranteed to land
   * after the page stopped listening. The only escape was a reload, and
   * nothing on screen ever suggested one.
   *
   * COMING BACK IS THE USER MOVING. The law is that the world never moves
   * unless you moved it, and a poll would break it: statements would arrive
   * over your shoulder while you were reading. Returning to the tab is a
   * gesture, and it is the exact moment a person is ready to be told what
   * changed — so that is the only trigger, and only after long enough away
   * that something plausibly did.
   *
   * Nothing is rebuilt destructively. The balls effect already merges a
   * fetched list against what is standing — `fetched`/`kept` reconciles by
   * both ids so a reload can never double a memory — so new rows JOIN the
   * ground the way a kept memory does, and orbs already on screen keep their
   * homes. That is why this is three setState calls and not a re-pour.
   *
   * The board is deliberately absent: it refreshes on its own already
   * (`rebuildBoard`, `restoreLead`, and the edit path), and a room rehydrates
   * when you travel toward it. Only the three genuinely frozen layers are here.
   */
  /**
   * TAKE IN A BOARD THAT ARRIVED AFTER MOUNT — all three pieces, not two.
   *
   * The boot path sets THREE things from one `loadTopOfMind`: the artifact,
   * its entries, and `adopted` — which is the one the poster actually reads.
   * The first version of the refetch below set the first two and the poster
   * went on saying `Forming — nothing adopted yet` with a built board sitting
   * in state behind it. The request fired at +6.1s, the fix looked done, and
   * the screen was unchanged; only watching the screen rather than the network
   * caught it.
   *
   * The artifact, actionable entries and displayed lead must agree. Keeping
   * a boot-time override after replacing the entries made the page act on a
   * different sentence than the one it showed. Absorption updates all three;
   * it never moves the camera or replaces an open inspiration/reflection.
   */
  /* `again`: the reading that is here already, read once more by its id. That answer leaves out what may stand in from elsewhere. */
  const absorbBoard = useCallback((tom: TopOfMind | null, again = false) => {
    if (!acceptsReadingSnapshot(latestReadingRef.current, tom, storageScope?.profileId)) return false;
    if (!again) homeHeard.current = { answers: homeHeard.current.answers + 1, entries: tom?.entries ?? [], asked: tom ? askedFor.current.get(tom) : undefined };
    if (tom?.supportChanged && atWallRef.current.kind === "self") {
      setProv((current) => current && !tom.entries.some((entry) => entry.body === current.lead && !entry.supportChanged) ? null : current);
    }
    latestReadingRef.current = tom;
    readingNeedsLatestRef.current = false;
    setReadingCheckFailed(false);
    setReadingLoadPhase("ready");
    setTopOfMind(tom);
    setNotes(tom?.entries ?? []);
    /* AND THE CLOCK HAS TO KNOW THE ENTRY EXISTS.
       This is the whole reason the first two versions of this did nothing
       visible. `deriveAmbition` gates on `adopted.createdMs <= T`, and `T`
       starts at `Date.now()` when the page loads and afterwards only ever
       advances to a MEMORY's `capturedMs`. A board entry is derived about
       three seconds after the memory it comes from, so it is permanently in
       the future of a clock that has never heard of it — the poster was
       right to hide it, and `setAdopted` fired into a world that then
       correctly ignored it.

       The operation is line-for-line the one the pour loop already does for
       layer 1, and that comment states the rule this obeys: "this only ever
       moves `TRef` forward, and only to something that exists." An entry the
       server has built exists. Winding BACK is untouched, because `Math.max`
       cannot move a clock backwards — deliberately no dial guard here, for
       the same reason the pour loop has none: the interaction between a wound
       dial and something newly arrived is one behaviour, and it should not
       have two answers depending on which layer arrived.

       Three versions of this fix looked correct and changed nothing on
       screen. The first set two of the three states the boot path sets; the
       second added the third; only watching the POSTER rather than the
       network or the state found the clock. */
    for (const e of tom?.entries ?? []) TRef.current = Math.max(TRef.current, e.createdMs);
    const lead = tom?.entries.find((e: Entry) => e.pinned) ?? tom?.entries[0];
    setAdopted(lead ? { ambition: lead.body, groupName: null, createdMs: lead.createdMs } : null);
    return true;
  }, [storageScope?.profileId]);

/** How long a card's Try again may wait before it is a failed read again. */
const RETRY_READ_LIMIT_MS = 20_000;
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      /* A later day opens on the newest, however short the glance it opens at. */
      if (away < LEAD_AWAY_MS && !opensAnotherDay(dayHere.current, lastPress.current)) return;
      /* the fixture has no server to ask, and a signed-out visitor has no
         business making three requests that will all 401 */
      if (offlineRef.current) return;
      /* THE SAME GUARD AS THE FIRST READ AND THE RECOVERED-SAVE READ. A save
         or a delete made while this list was in flight is not in it, and
         writing it over the field would drop the new memory or bring back the
         deleted one until the next refresh. A list that raced a mutation is
         simply not used — the field already holds the newer truth. */
      const sourceRead = sourceListMutationRef.current;
      void Promise.allSettled([
        loadInspirations(undefined,{scope:storageScope??undefined,...(!personalFieldDemand.current?{page:{limit:HOME_FIRST_PAGE}}:{})}).then((field) => {
          if (sourceListMutationRef.current !== sourceRead) return;
          setInspirations(field.inspirations);
          setFieldBeyond(beyondOf(field));
        }),
        readSkyRef.current(),
      ]);
      /* THE NEWEST READING, not another look at the one on screen: a tab left
         open kept yesterday's line until a reload (2026-12-28). `useHeldReading`
         decides whether it may take its place. Behind an open composer nothing
         is replaced, and a pending save offers its own reading explicitly. */
      if (latestReadingRef.current) {
        if (!sourceProcessingActiveRef.current && !isEditableTarget(document.activeElement)) readingNeedsLatestRef.current = true;
        verifyReadingRef.current(false);
      }
      else if (!sourceProcessingActiveRef.current && !isEditableTarget(document.activeElement)) {
        void loadPersonalReading().then((tom) => {
          if (!sourceProcessingActiveRef.current && !isEditableTarget(document.activeElement)) absorbBoard(tom);
        }).catch(() => undefined);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  /**
   * One detail, fetched at most once per session. Returns the cached row
   * immediately when it is already in hand — which, thanks to the background
   * sweep below, is the common case by the time anything is tapped.
   */
  const loadDetail = useCallback((id: string): Promise<InspirationDetail | null> => {
    // A remembered original is not a current read: reflections, permissions
    // or the source itself may have changed since the previous opening.
    const inFlight = detailPendingRef.current.get(id);
    if (inFlight) return inFlight;
    const active = atWallRef.current;
    const profile = active.kind === 'agent' ? active.id : storageScope?.profileId;
    const p = loadInspiration(id, profile)
      .then((row) => {
        detailsRef.current.set(id, row);
        detailPendingRef.current.delete(id);
        return row;
      })
      .catch(() => {
        /* leave it absent: the tap path falls back to the preview */
        detailPendingRef.current.delete(id);
        return null;
      });
    detailPendingRef.current.set(id, p);
    return p;
  }, []);
  const loadDetailRef = useRef(loadDetail);
  loadDetailRef.current = loadDetail;

  /* The loop is built once and must call the CURRENT rotation, the same
     reason every other seam in this file reaches through a ref. */
  /* THE LIGHT GOES WHERE THE LINE POINTS (founder, 2026-11-20: "nothing
     saved yet -> save an inspiration should highlight; chat about it -> chat
     button should highlight; mentioning principle -> star on right could be
     bigger and spark brighter"). A line marks what it invites with
     `data-invites`; read off what the bubble now shows, a frame after the tap
     and again once a slower line has landed. A line inviting nothing (See
     all) lights nothing, and a return from a page never lights anything,
     since only a tap moves `barBeckon`. */
  useEffect(() => {
    if (!barBeckon) return undefined;
    let done = false;
    const look = () => {
      const to = document.querySelector<HTMLElement>('.jar-char-bubble[data-invites], .jar-char-bubble [data-invites], .waka-under [data-invites]')?.dataset.invites;
      if (done || (to !== 'save' && to !== 'chat' && to !== 'star')) return;
      done = true; setBeckonLit({ n: barBeckon, at: Date.now(), to });
    };
    const frame = requestAnimationFrame(look);
    const later = window.setTimeout(look, 350);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(later); };
  }, [barBeckon]);
  /* THE BECKON ENDS ON ITS OWN (code review, 2026-11-27). Whether it shows
     was only re-checked on a render, so with nothing else rendering the
     flare's wrapper stayed mounted: the asterisk held full light and never
     glinted again, and under reduced motion its glow stayed lit. Once the
     1.7s window closes, a render lets the light return to rest. */
  useEffect(() => {
    if (!beckonLit.n || !beckonLit.at) return undefined;
    const n = beckonLit.n;
    const timer = window.setTimeout(() => setBeckonLit(b => (b.n === n ? { ...b, at: 0 } : b)), Math.max(0, 1700 - (Date.now() - beckonLit.at)));
    return () => window.clearTimeout(timer);
  }, [beckonLit.n, beckonLit.at]);
  const creatureSpeaksRef = useRef(creatureSpeaks);
  creatureSpeaksRef.current = creatureSpeaks;

  // Arrival always belongs to Top of Mind. Activity is requested by an
  // avatar tap; an unsolicited greeting must not replace the reading.

  /* ------------- derived data (changes only when data changes) ------------- */

  /**
   * THE DATES YOU CAN ACTUALLY GO TO (founder, 2026-08-30: "instead of this
   * draggable line, when clicking on now, just show the major dates to make
   * them clickable").
   *
   * The rail asked a person to HUNT. Find a hairline, hold it, drag, read a
   * date that appears under your own finger, let go, and find out whether
   * that was the moment you meant. Every step of that was approximate, and
   * the instrument was hard to hold besides — "hard to drag", "moves around",
   * "not right under the word" are three separate reports about one gesture.
   *
   * A wall does not change continuously. It changes on the days something was
   * kept, a door moved, or a version was written, and every position between
   * two of those shows the identical wall. So the stops ARE those moments:
   * what the rail spent its whole length offering was mostly the same answer
   * at a thousand different heights.
   *
   * ROLLED UP UNTIL THE LIST IS STILL A LIST. A year of keeping is hundreds
   * of days, and hundreds of rows is the hunt again in a menu's clothes. So:
   * the days, if the days fit; else the months that HOLD something; else the
   * years. The finest grain readable at a glance — and never an empty month,
   * which is the other thing the rail's tick marks got wrong, since they
   * marked the calendar rather than the archive.
   *
   * Each stop lands at the END of its day, month or year, because winding to
   * a moment shows what the wall held UP TO it: "Aug 12" must include the
   * twelfth. Newest first, so the list reads down into the past — the
   * direction the rail hung, and the direction an archive is drawn in.
   */
  const dialStops = useCallback((moments: readonly number[], end: number) => {
    /* `HistoryGrain` came from `space-kinds/group-history`, which is gone
       with rooms — the door ledger was the only thing that needed to know
       which grain a stop stood at, so the three words live here now, beside
       the only code left that rolls between them. */
    const roll = (
      grain: "day" | "month" | "year",
      key: (d: Date) => string,
      last: (d: Date) => number,
      label: (ms: number) => string,
    ) => {
      const seen = new Map<string, number>();
      for (const ms of moments) {
        const d = new Date(ms);
        const k = key(d);
        if (!seen.has(k)) seen.set(k, Math.min(last(d), end));
      }
      return Array.from(seen.values())
        .sort((a, b) => b - a)
        /* `now` is the first row and already means the end of today, so a
           stop within half a day of it is the same destination said twice */
        .filter((at) => end - at >= DAY_MS / 2)
        .map((at) => ({ at, label: label(at), grain }));
    };
    const lastMs = (y: number, m: number, day: number) =>
      new Date(y, m, day, 23, 59, 59, 999).getTime();
    const days = roll(
      "day",
      (d) => `${d.getFullYear()}.${d.getMonth()}.${d.getDate()}`,
      (d) => lastMs(d.getFullYear(), d.getMonth(), d.getDate()),
      (ms) => dateWords(ms, end, localeRef.current),
    );
    if (days.length <= DIAL_STOPS) return days;
    const months = roll(
      "month",
      (d) => `${d.getFullYear()}.${d.getMonth()}`,
      /* day 0 of the next month is the last day of this one */
      (d) => lastMs(d.getFullYear(), d.getMonth() + 1, 0),
      /* THE WORDS ARE `words.ts`'S, NOT THIS FILE'S. It carried a
         `toLocaleDateString("en-US")` and its own year rule, which was
         correct while the product spoke one language and silently wrong the
         moment it spoke two — a Korean wall labelling its rows in English.
         `dialMonth` keeps the rule and knows both hands. */
      (ms) => dialMonth(ms, end, localeRef.current),
    );
    if (months.length <= DIAL_STOPS) return months;
    return roll(
      "year",
      (d) => `${d.getFullYear()}`,
      (d) => lastMs(d.getFullYear(), 11, 31),
      (ms) => dialYear(ms, localeRef.current),
    );
  }, []);

  const dial = useMemo(() => {
    /* EVERY WALL'S DATES ARE THAT WALL'S OWN LIFE, NOT YOURS.
       The dial winds the wall you are standing on, so the moments it offers
       are that wall's. AN AGENT's are the days it kept something — the
       ruling from #283, kept here verbatim because it is right and the
       rewrite that moved this code would have silently dropped it:
       "standing on Scout's wall the rail spanned YOUR years — and the scrub
       (scene-scoped since one-wall-one-scene) wound Scout's ground against a
       stranger's timeline. The wall's rail is the wall's memories, exactly as
       a room's is the room's." Their fix was about WHOSE moments; the move
       was about how they are offered, and the two are the same wall seen
       from two sides. Null until the bundle lands, like everything else
       behind the wake.

       A ROOM'S OWN DATES WERE THE THIRD BRANCH — the days its door moved and
       its readings were written, read out of the timeline the room's fetch
       filled. They went with rooms (founder, 2026-10-12: "방 없애"). */
    /* now — and `now` moves when something is kept now (see clockMs) */
    const end = clockMs;
    const moments: number[] = [];
    if (atWall.kind === "agent") {
      const a = (agents ?? []).find((x) => x.agent.id === atWall.id);
      const caps = a?.inspirations ?? [];
      if (caps.length === 0) return null;
      /* the agent's captures arrive as ISO strings rather than the millis the
         viewer's own carry, so they are parsed rather than read */
      for (const cap of caps) {
        const ms = Date.parse(cap.capturedAt);
        if (Number.isFinite(ms) && ms > 0) moments.push(ms);
      }
    } else {
      if (!inspirations || inspirations.length === 0) return null;
      for (const s of inspirations) {
        if (Number.isFinite(s.capturedMs) && s.capturedMs > 0) moments.push(s.capturedMs);
      }
    }
    const stops = dialStops(moments, end);
    /* NOTHING TO WIND BACK TO IS NOT AN EMPTY LIST, IT IS NO INSTRUMENT.
       A wall whose whole life is today would drop a menu holding one row
       reading `now` — a control offering you the place you are already
       standing. The word goes with it, which is right: it was only ever the
       handle on a thing there is none of here. */
    if (stops.length === 0) return null;
    return { end, stops };
    /* `agents` is a dependency because an agent's bundle lands after
       arrival, so its dates must re-read when it does. `groupPastTick` was
       here for the same reason on a room's wall and went with rooms. */
  }, [inspirations, agents, clockMs, atWall, dialStops]);

  /* `selectedGroupStop`, `selectedGroupHistory` and `currentGroupHistory`
     are gone: the three captions a room's dial wore — what happened at the
     stop you parked on, and what happened today — read out of the door
     ledger `groupHistoryEvents` built. A date on your own wall is a date. */
  /* ------------- palette: resolve vars once, re-raster sprites ------------- */
  /* THE WORDS COME BEFORE THE LIGHT THEY ARE SAID IN (2026-12-29). This ran as
     the page mounted, under the loading screen, and on a slow phone the line
     the person came for waited behind every bake. So nothing is baked until
     home stands and its line is painted, then one bake a frame, so a press is
     let in between. Where everything stands is measured by the loop from its
     first frame, with or without a palette, so nothing moves when the creature
     comes. A reading that is slow to answer does not hold the creature. */
  const filmRef = useRef<(grainUrl: string | null) => void>(() => undefined);
  useEffect(() => {
    if (phase === 'loading' || paletteRef.current) return undefined;
    let frame = 0, later = 0;
    const bake = () => {
      const root = measured.root.current, ctx2d = measured.canvas.current?.getContext("2d");
      if (!root || !ctx2d) return;
      const bakes = bakePalette(root, renderScale(window.innerWidth, window.innerHeight), ctx2d);
      const next = () => {
        const step = bakes.next();
        if (!step.done) { frame = requestAnimationFrame(next); return; }
        /* The web view found its real ratio while this was baking: with no palette yet there was
           nothing for the world to re-bake, and it would stand soft (founder's iPhone, 2026-12-14). */
        if (step.value.dpr !== renderScale(window.innerWidth, window.innerHeight)) { bake(); return; }
        paletteRef.current = step.value;
        filmRef.current(step.value.grainUrl);
        const bag = ballsRef.current;
        if (bag) for (const b of bag.list) colorBall(b, TRef.current);
        simApiRef.current?.wake();
      };
      next();
    };
    if (readingLoadPhase === 'loading') later = window.setTimeout(bake, LINE_FIRST_MS);
    /* the frame after the one that paints the words */
    else frame = requestAnimationFrame(() => { frame = requestAnimationFrame(bake); });
    return () => { cancelAnimationFrame(frame); clearTimeout(later); };
  }, [phase, readingLoadPhase]);
  useEffect(() => {
    /* the film is laid on the DOM layer here — never per frame */
    let laid: string | null = null;
    const layFilm = (grainUrl: string | null) => {
      const root = measured.root.current;
      const grainEl = measured.grain.current;
      if (grainEl && grainUrl && grainUrl !== laid) {
        laid = grainUrl;
        grainEl.style.backgroundImage = `url(${grainUrl})`;
        grainEl.style.backgroundSize = `${FILM_CSS_PX}px ${FILM_CSS_PX}px`;
        /* AND THE SAME FILM IS AVAILABLE TO THE DOM.
           The world's grain is one layer painted over the canvas, so anything
           drawn ABOVE that layer — the creature's speech, for one — came out
           clean while everything under it carried the emulsion. Founder: "the
           speech bubble doesn't match the grainy texture of the character and
           the product."
           The tile is published as a variable rather than copied, so there is
           one film and it is baked once: a second tile would be a second
           texture that looks like the first until a DPR change moves one of
           them. */
        root!.style.setProperty("--jar-grain", `url(${grainUrl})`);
        root!.style.setProperty("--jar-grain-size", `${FILM_CSS_PX}px`);
      }
    };
    filmRef.current = layFilm;
    /* one surface, so this bakes once — and again only on a DPR change.
       THE WORLD RE-BAKES ITS PALETTE AT A NEW RATIO (`measure` in the
       simulation) AND THE FILM HAS TO FOLLOW IT (founder's iPhone,
       2026-12-14: "why character in home still blurry when its fine in
       principles"). It was laid once, here: a page that mounted while the
       web view still said 1 kept a film of 1x cells magnified 3x over the
       creature after the world itself had become sharp — the soft mottle
       `rasterFilm` exists to end. So when the viewport settles, a frame
       after the world has re-measured, the film is laid again if the
       palette it came from is a new one. */
    let frame = 0;
    const off = onViewportSettle(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { frame = 0; layFilm(paletteRef.current?.grainUrl ?? null); });
    });
    return () => { off(); cancelAnimationFrame(frame); };
  }, []);

  /* NO IMAGE EVER RIDES AN ORB (founder, 2026-09-08, over a screenshot of a
     ball wearing the LinkedIn mark: "What is this LinkedIn logo? It's weird.
     Remove it. The balls should never have those logos or anything.").

     What stood here fetched each memory's og:image, circle-clipped it into
     two offscreen sprites at load, and the field drew the photo INSTEAD of
     the disc. On a link to a company page that image is the company's logo,
     so the world quietly filled with other people's brands — and the disc is
     the one thing in this product that carries meaning: light is aliveness,
     hue is whose it is, resolution is what kind of mind kept it. A logo
     overwrites all three with an advertisement.

     Gone with it: `urlById`, the sprite bake, `Ball.img` and `Ball.imgUrl`,
     and the image branch in `field-paint`. The attachment's image is still
     fetched and still shown where a picture belongs — inside the memory when
     you open it. It simply never becomes the memory's body. */

  /** THE SKY, AS THE FORMING LINE COUNTS IT: the signals still emerging,
      each with the moment it first appeared so the dial can wind past it. */
  const emerging = useMemo(
    () =>
      (signals ?? [])
        .filter((p) => p.status === "emerging")
        .map((p) => ({ createdMs: p.createdMs })),
    [signals],
  );

  /* ------------- HQ chrome derived from time T (discrete facts only) ------------- */
  /* ═══ `groupChromeAt` IS GONE — THE ROOM AS IT STOOD AT T ══════════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     THE RULE IT EXISTED TO HOLD IS WORTH KEEPING IN WRITING, because your
     own wall obeys the same one and nothing else states it this plainly: a
     history must never print today's sentence over a month that had a
     different one, or over a month that had none at all. So this never fell
     back to the live board — if the version standing at T was not in hand it
     said the room's name and waited, and if the room had no board at T it
     said so with the month beside it. It stamped `asOf` only when the past
     sentence DIFFERED from the one up now, because a date on an unchanged
     sentence reports a change that did not happen. And nothing was ever
     "forming" in the past: an open proposal is a thing on its way to
     becoming what a room believes, and in March it either became it or it
     did not.

     It also carried the one caching subtlety of the whole room surface:
     winding inside a verified snapshot reused the version, and revalidating
     the room cleared that cache, because a version can survive while access
     to it changes. */

  const applyChrome = useCallback(
    (T: number) => {
      const nowMs = dial ? dial.end : Date.now();
      /* THE DIAL WINDS THE WALL YOU ARE STANDING ON. An agent's own life is
         its own dial range, and its poster rewrites through it exactly as
         yours does — the same machinery, pointed at a different history. */
      const next: WallChrome =
        atWall.kind === "agent"
          ? deriveAgentChrome(
              (agents ?? []).find((a) => a.agent.id === atWall.id) ?? {
                agent: { id: atWall.id, name: atWall.name, kind: "agent", createdAt: "" },
                direction: { current: null, history: [] },
                topOfMind: { notes: [] },
                inspirations: [],
              },
              T,
              nowMs,
              localeRef.current,
            )
          : /* A ROOM'S BOARD USED TO BE THE THIRD BRANCH, and the bug it
               fixed is the reason this comment survives the branch. There was
               no room branch at all once: standing in a room fell through to
               `deriveAmbition`, which reads YOUR adopted ambition and YOUR
               notes — so a room wall never had a poster of its own, and the
               boot loop's `setAdopted` was covering for that by writing the
               room's sentence into your slot. Deleting the cover-up left the
               room blank, which is how one bug wearing two faces gets found.
               Rooms are gone (founder, 2026-10-12: "방 없애"); the lesson is
               that a wall must derive its own claim from its own material,
               and the two walls left both do. */
            (() => {
              const current = deriveAmbition(nowMs, adopted, notes);
              const at = deriveAmbition(T, adopted, notes);
              return {
                text: at.text,
                awayFrom: null,
                formingAlt: topOfMind?.supportChanged ? say("worldReadingSupportChanged") : null,
                asOf:
                  at.text && at.text !== current.text && nowMs - T > 60_000
                    ? monthTag(T, localeRef.current)
                    : null,
                /* WHAT IS OVERHEAD, IN WORDS. The forming line counts the sky
                   — the signals still emerging — because that is now what is
                   literally above the poster. It is time-aware too: scrub back
                   past a pattern and it reports what existed then, or says
                   nothing at all. */
                forming: formingWords(T, emerging, localeRef.current),
                /* Nothing synthesized and nothing kept: the honest empty, and
                   it is the artifact's absence that says so, not a guess. */
                empty: topOfMind === null && (inspirations?.length ?? 0) === 0,
                prevText: null,
              };
            })();
      setChrome((prev) =>
        prev.text === next.text &&
        prev.awayFrom === next.awayFrom &&
        prev.formingAlt === next.formingAlt &&
        prev.asOf === next.asOf &&
        prev.forming === next.forming &&
        prev.empty === next.empty
          ? prev
          : /* what THIS WALL said last, so the poster lights the words that
               are new to it rather than the words it does not share with
               whatever wall was on screen a moment ago */
            { ...next, prevText: posterSaidRef.current.get(atWall.id) ?? null },
      );
    },
    /* `wokenGroups`, `groupFieldTick` and `groupReadTick` were here because a
       room's board arrived asynchronously into refs, which cannot trigger
       anything themselves, and depending on the ticks is what made a room's
       poster appear on arrival rather than at some unrelated later render.
       All three went with rooms. */
    [dial, adopted, notes, atWall, agents, emerging, topOfMind, inspirations],
  );
  /* AND THE WALL REMEMBERS WHAT IT SAID, once it is on screen saying it.
     After the commit, not inside the updater: the sentence has to be recorded
     as SHOWN, and a state updater can run more than once for one render. Empty
     is not a thing a wall said — a wall that has nothing yet must still get
     its first sentence delivered rather than held. */
  useEffect(() => {
    if (chrome.text) posterSaidRef.current.set(atWall.id, chrome.text);
  }, [chrome.text, atWall.id]);
  /* The fallback chain's provenance: when the poster is showing an entry of
     the board rather than a room's, that entry's own citations are what led to
     it — and under the canon an entry cites PATTERNS, so this is what the peek
     row beneath the poster is made of. Only used when no room supplied one. */
  useEffect(() => {
    if (adopted || !notes || notes.length === 0) return;
    const pinned = notes.find((n) => n.pinned);
    let best: JarNote | null = pinned ?? null;
    if (!best) for (const n of notes) if (!best || n.sortOrder < best.sortOrder) best = n;
    if (!best) return;
    const prov: Provenance = new Map();
    /* the same two hops: entry → its signals → the memories they were drawn
       from, which is what the row beneath the poster is actually made of */
    for (const c of best.citedSignals)
      for (const e of evidenceBySignalRef.current.get(c.id) ?? [])
        if (!prov.has(e.inspirationId)) prov.set(e.inspirationId, e.quote);
    if (prov.size > 0) setProvenance((prev) => (prev.size > 0 ? prev : prov));
  }, [adopted, notes]);

  const applyChromeRef = useRef(applyChrome);
  applyChromeRef.current = applyChrome;
  useEffect(() => {
    applyChrome(TRef.current);
  }, [applyChrome]);

  /**
   * WHAT EVERY OTHER WALL HOLDS, NOW.
   *
   * The dial winds the wall you are standing on and only that one — so every
   * other column reads at present time, which is why this is derived at
   * `nowMs` rather than at T. It exists because a neighbouring wall is
   * genuinely visible (the loop admits the leftmost strip of it) and a wall
   * that went blank the moment you stepped off it would be a thing popping
   * out of existence.
   *
   * A ROOM CAME FROM A REF THE FETCH FILLED, and the deps were the argument:
   * `groupFieldTick` for the state the FETCH bumped and `wokenGroups` for the
   * state ARRIVAL bumped, both, so the read could not be stale from either
   * direction. The first was MISSING once, and that was half of a defect the
   * founder reported twice: "dont make the text be there and reload when
   * character goes to the room. keep it rendered and dont rerender when
   * character arrives." Rooms are gone; the rule they taught — a wall's words
   * must be derivable before you arrive, not because you arrived — is what
   * this memo is still for.
   */
  const wallChromeNow = useMemo(() => {
    const nowMs = dial ? dial.end : Date.now();
    const m = new Map<string, WallChrome>();
    for (const w of walls) {
      if (w.kind === "agent") {
        const a = (agents ?? []).find((x) => x.agent.id === w.id);
        /* in the reader's language: `formingAlt` is a sentence */
        if (a) m.set(spaceKey(w), deriveAgentChrome(a, nowMs, nowMs, locale));
      } else {
        const at = deriveAmbition(nowMs, adopted, notes);
        m.set(spaceKey(w), {
          text: at.text,
          awayFrom: null,
          formingAlt: topOfMind?.supportChanged ? say("worldReadingSupportChanged") : null,
          asOf: null,
          forming: formingWords(nowMs, emerging, localeRef.current),
          empty: topOfMind === null && (inspirations?.length ?? 0) === 0,
          prevText: null,
        });
      }
    }
    return m;
  }, [walls, agents, dial, adopted, notes, emerging, topOfMind, inspirations, locale]);
  /** What an agent's wall holds up: its own reading, never yours.
      FROM ITS OWN BUNDLE AT NOW, NOT FROM `chrome`. `chrome` is written by
      `applyChrome` in an effect AFTER `atWall` changes, so the first render on
      the agent's wall still held YOUR sentence — under "This is what's on my
      mind right now." And `chrome.text` is the reading at the dial's T, which
      is not "right now" once the dial is wound back (code review,
      2026-10-16). It is read in render from the agent's own bundle.
      AND IT IS THE LEAD, NOT THE NEWEST. `loadAgentBundle` sets
      `direction.current` by the same rule as your bubble's `lead` — pinned,
      else first in the board's order — while the history's newest entry by
      date can be an unpinned later one (code review round 2, 2026-10-16). */
  const standingBundle = standingAsAgent
    ? (agents ?? []).find((a) => a.agent.id === atWall.id) ?? null
    : null;
  const agentSays = standingBundle?.direction.current?.ambition ?? null;
  /* NO BUBBLE UNTIL THE AGENT'S BUNDLE IS HERE. While its first load is
     pending — or failed — the app does not know whether the agent has formed
     anything, and "nothing adopted yet" would be a claim about it. Founder:
     "no bubble at all while there is nothing true to put in it." A loaded
     bundle with no reading still says the resting line, because then it is
     true (code review round 3, 2026-10-16). */
  /* AND NONE WHILE ITS READING COULD NOT BE READ. A failed top-of-mind read
     lands as an empty board, which would say "I haven't formed anything yet"
     over a reading that exists (final review, 2026-10-16). */
  const agentBundleMissing = standingAsAgent &&
    standingBundle === null;
  /* AND THE RESTING LINE IS THE AGENT'S AT NOW, from `wallChromeNow`, for the
     same reason `agentSays` is not `chrome`: `chrome.formingAlt` is written
     an effect late and at the dial's T. */
  const agentIsEmpty = standingAsAgent && !agentBundleMissing && !agentSays && !standingBundle?.topOfMind.notes.length &&
    standingBundle?.inspirationTotal === 0;
  /* WITH NO READING YET: what is true now (2026-12-30). One save has nothing to
     connect to, and two stand still between readings; it says it is looking only
     while something of theirs is being read. Else it has them, and asks for
     nothing, in the same words whatever the save was about. One waiting on the phone for the
     network is one they have saved: home had asked for "just one" over it. */
  const beingRead = readingRefresh.busy || sourceProcessing.phase === 'queued' || sourceProcessing.phase === 'processing';
  const savedInAll = (inspirations?.length ?? 0) + fieldBeyond;
  /* and until the list has it: for a second between the two it asked again */
  const waitedFor = useRef<string | null>(null);
  if (savedInAll) waitedFor.current = null; else if (outbox.waiting) waitedFor.current = storageScope?.profileId ?? null;
  const firstOnItsWay = !savedInAll && waitedFor.current !== null && waitedFor.current === (storageScope?.profileId ?? null);
  const personalResting = !savedInAll ? firstOnItsWay ? 'worldPersonalResting' : 'worldEmptyAsk' : restsNow ? 'wakaRests' : savedInAll > 1 && beingRead && !unread ? 'worldPersonalReadingNotReady' : 'worldPersonalResting';
  const restingWord = standingAsAgent
    ? agentIsEmpty ? say("worldAgentNoMemories") : wallChromeNow.get(spaceKey(atWall))?.formingAlt ?? say("worldFormingNothingAdopted")
    : say(personalResting);

  /**
   * WHAT EACH WALL'S CLAIM RESTS ON.
   *
   * One field, many claims: this is not a set of memories per wall but which
   * of the SAME memories each wall's ambition was built from — so travelling
   * re-elects the peek row out of the one ground, and nothing beneath ever
   * moves. A wall with nothing here gets a genuinely empty band, on purpose.
   */
  useEffect(() => {
    const m = new Map<string, Provenance>();
    /* `spaceKey` AT THE WRITING END TOO -- see the rule below. These were
       hand-spelled (`"self:"` and `` `agent:${id}` ``), which agreed with the
       reader only because the self wall's id happens to be "". Give it one and
       the peek row silently empties. */
    m.set(spaceKey({ kind: "self", id: "", name: SELF_WALL_NAME, col: 0 }), provenance);
    for (const a of agents ?? []) {
      const prov: Provenance = new Map();
      const byId = new Map(a.inspirations.map((s) => [s.id, s] as const));
      const held = a.direction.current;
      for (const id of held?.groundedIn ?? []) {
        const s = byId.get(id);
        if (s) prov.set(id, s.quote);
      }
      m.set(spaceKey({ kind: "agent", id: a.agent.id, name: a.agent.name, col: 0 }), prov);
    }
    /* A ROOM LIT THE STATEMENTS ITS BOARD WAS BUILT FROM, and one rule from
       that branch is worth keeping where the next person will read it: the
       map is KEYED BY THE FUNCTION THAT READS IT. The room's entry was
       hand-spelled `room:${w.id}`, then a mechanical rename made it
       `cached:${w.id}` — two spellings, both wrong, because the only reader
       is `wallProv.get(spaceKey(w))`. A room's provenance was therefore never
       found and its peek row was empty every time. Call `spaceKey` at both
       ends and the two cannot disagree -- which, as of 2026-10-15, this
       finally does. The two surviving entries were still hand-spelled and
       agreed with the reader only by luck: `"self:"` matches
       `spaceKey({kind:"self", id:""})` for exactly as long as the self wall's
       id stays empty. */
    wallProvRef.current = m;
    simApiRef.current?.setProvenance(m);
  }, [provenance, agents, inspirations, walls]);

  /* The field's own invariant, reachable from the console — see SimApi.audit
     for why counting it beats looking at it. Dev-gated with the page itself. */
  useEffect(() => {
    if (!showsDebug()) return undefined;
    const w = window as unknown as {
      wakaField?: () => FieldAudit | null;
      wakaSim?: () => SimApi | null;
    };
    w.wakaField = () => simApiRef.current?.audit() ?? null;
    /* The whole control surface, for a console or a test that needs to drive
       the layout without a pointer in the way. Bisecting "the button did not
       work" from "the command did not work" is otherwise guesswork. */
    w.wakaSim = () => simApiRef.current;

    return () => {
      delete w.wakaField;
      delete w.wakaSim;
    };
  }, []);

  /* ---------------- the simulation: one rAF loop, refs only ----------------
     IT LIVES IN `canvas/simulation.ts` NOW, and this is the whole of what is
     left here: the four facts that end one run of the loop and start the next.

     `docs/reviews/code-quality-2026-10-11.md` finding 7 asked for exactly this
     cut and for no other one in this file. What was 5,637 lines of effect body
     captured 49 bindings from this scope against this same four-entry array,
     and argued the staleness of two of them. All 49 are now named members of
     `SimulationOptions`, each carrying a claim about whether it may be stale.
     The behaviour is unchanged; what changed is that the question "can this go
     stale" now has an answer written next to every input.

     THE ARRAY IS STILL THE SHORT ONE, FOR THE REASONS IT ALWAYS WAS. The three
     VALUES below — `inspirations`, `agents`, `walls` — are snapshots, so each
     one must be here or it is a stale capture by construction; `pourSig` is
     what stands in for `inspirations` (see its own note). `groupFieldTick`
     triggers a rebuild and is not read by the loop at all. Everything else the
     loop needs is a ref, which is why 41 of 49 inputs can change under a
     running loop without a rebuild — and why `citations` and `signals` can
     stay off this list. That argument has not moved: it is at the foot of
     `startSimulation`, where it has always been. */
  useEffect(
    () =>
      startSimulation({
        measured,
        inspirations,
        agents,
        setDialAway,
        setInField,
        setInSky,
        setSkyInView,
        setSelectedId,
        agentsRef,
        asideRef,
        atWallRef,
        ballsRef,
        bornRef,
        carryRef,
        creatureSpeaksRef,
        dialRef,
        fieldLoadingRef,
        headingRef,
        inspirationsRef,
        lastGoRef,
        openSeekRef,
        paletteRef,
        panelArrowRef,
        pushArrivedRef,
        pressFlareRef,
        selectedIdRef,
        simApiRef,
        skyRef,
        slotH,
        TRef,
        wallsRef,
      }),
    [pourSig, agents, walls],
  );
  useEffect(() => {
    simApiRef.current?.setCovered(canvasCovered);
  }, [canvasCovered, pourSig, agents, walls]);
  /* Input stops at once under a page (above); the body goes aside once the
     veil is in, so the world draws one more frame without it, then rests. */
  useEffect(() => {
    if (bodyCovered) simApiRef.current?.wake();
  }, [bodyCovered]);

  /**
   * AND WHEN THE SKY LANDS, THE GROUND IS LIT AGAIN — IN PLACE.
   *
   * The pour above bakes `hasNotes` / `quote` / `terms` into every ball at
   * construction, and `colorBall` reads them to decide the cited floor, the
   * cited lift and the frontier. (There was a fourth, `hasGroup`, and a floor
   * under it: a memory glowed a little more when a pattern resting on it had
   * been shared into a room. It went with rooms — founder, 2026-10-12: "방
   * 없애" — along with `FIELD_FLOOR_IN_GROUP` and `Signal.sharedGroupIds`,
   * which was the only thing that could ever set it true.) But the sky is two
   * requests deep — `loadSignals`, then a `loadSignal` per signal, in sequence
   * — so on any real page load `citations` arrives AFTER the archive, the
   * agents and the walls have all settled, which is after the last pour. Every
   * memory a pattern rests on was therefore lit as if nothing rested on it, and
   * decayed to dark like an untended one; `frontier` flipped true for every
   * memory older than three days, so the companion announced an archive with
   * nothing built on it while patterns rested on all of it. It came right by
   * accident on any later change to the agents or the walls — travelling to a
   * room, or coming back to the tab after a long absence — which is why it read
   * as "the field is dim until I wander around" rather than as a bug.
   *
   * WHY NOT `citations` AND `signals` IN THE POUR'S DEPENDENCY LIST. Because
   * that re-pours the whole field: a new list, new balls, new drift phases,
   * new homes, and a re-entry animation for memories that never moved. The
   * comment above it means what it says, and the last time this loop was
   * rebuilt out from under itself the camera restarted at column zero
   * mid-travel. Nothing here needs a new field — the balls are correct in every
   * respect except four facts they could not have known yet.
   *
   * WHY NOT A REF READ AT USE TIME EITHER. That is the right shape for the
   * POUR, and `skyRef` is exactly that, but a ref cannot be the whole answer:
   * a ref makes a read fresh whenever it happens, and the problem here is that
   * the read never happens again at all. Something has to run when the sky
   * lands, and this is the smallest thing that can — no rebuild, no relayout,
   * no motion, just the four facts re-derived through the same `skyOf` the
   * pour uses and the light recomputed. The palette effect re-colours the same
   * list the same way for the same reason.
   *
   * The light changes instantly rather than swelling. `simApi.relight` eases
   * one orb up when YOU answer a memory, because that is an event you caused
   * and are watching; this is the page finishing loading, and forty orbs
   * blooming at once would announce a network round-trip as if it were news.
   */
  useEffect(() => {
    const bag = ballsRef.current;
    if (!bag) return;
    for (const b of bag.list) {
      /* Only the viewer's own ground is built from the sky. An agent's and a
         room's memories come through `makeAgentBall`, which never consults
         citations, and re-deriving would silently blank the little they do
         carry. Empty string IS the self wall's id — see makeBall. */
      if ((b.agentId ?? "") !== "") continue;
      /* A memory kept in this session is known to the server under `sigId`,
         and the citation index is keyed by the server's id — so a pattern
         that lands on something said into the mouth minutes ago finds it. */
      const above = skyOf(
        b.sigId ?? b.id,
        sky.citations,
        sky.signals,
        sky.posterSignalIds,
        sky.principleSignalIds,
      );
      b.hasNotes = above.cited;
      /* the three facts the light grades by — see carryOf */
      b.roots = above.roots;
      b.promotion = above.promotion;
      b.onPoster = above.onPoster;
      b.underPrinciple = above.underPrinciple;
      b.quote = above.quote;
      b.terms = above.terms;
      colorBall(b, TRef.current);
    }
    /**
     * AND THE POSTER'S OWN WORDS GO BACK ON TOP.
     *
     * `quote` has two writers. `simApi.setProvenance` puts the words a WALL'S
     * CLAIM was read from onto the memories under it, and its effect is
     * declared above this one — so when the sky lands, both fire and the
     * provenance quote is written first and overwritten here. A memory cited
     * by two patterns would then show the wrong one of the two under the
     * poster: not a crash, not a blank, just a sentence quietly swapped for
     * another true sentence, which is the kind of change nobody traces back.
     *
     * Re-applying restores the precedence that held before there was anything
     * to re-light: the poster's reading wins where it has one, the sky's fills
     * in everywhere else. Guarded because an empty map is not "no provenance
     * anywhere", it is "that effect has not run yet", and handing the sim an
     * empty one would clear the peek row the pour just elected. `setProvenance`
     * wakes the loop itself, which is why the plain wake is the other branch.
     */
    const wallProv = wallProvRef.current;
    if (wallProv.size > 0) simApiRef.current?.setProvenance(wallProv);
    /* the loop may have gone quiet with nothing to draw; this is a change */
    else simApiRef.current?.wake();
  }, [sky]);

  /* ---------------- winding this wall to a date ---------------- */

  /**
   * ONE PRESS, ONE MOMENT (founder, 2026-08-30: "instead of this draggable
   * line, when clicking on now, just show the major dates to make them
   * clickable").
   *
   * This is everything `scrubClient` did on every pointer-move, minus the
   * geometry — and the geometry was the whole of the trouble. A rail had to
   * read a clientY against a track's measured box to guess which millisecond
   * a finger meant; a date already says which one it means, so there is
   * nothing to read, nothing to freeze against a moving anchor, and no
   * mid-gesture readout to keep in sync with a handle.
   *
   * `parkedAt` is written HERE rather than on a release, because a press is
   * both the start and the end of this gesture. The list closes with it: the
   * question it was opened to answer has been answered.
   */
  const windTo = useCallback(
    (T: number) => {
      if (!dial) return;
      /* landing on today IS being at now — half a day of slack, so the last
         stop before the present cannot leave the word reading a date while
         the wall shows everything */
      const isNow = dial.end - T < DAY_MS / 2;
      setAtNow(isNow);
      parkedRef.current = isNow ? null : T;
      setParkedAt(isNow ? null : T);
      setTimeOpen(false);
      simApiRef.current?.windTo(T);
      applyChromeRef.current(T);
    },
    [dial],
  );
  /* AND THE LOOP IS WOKEN AGAIN ONCE THE NEW WORD IS ON SCREEN.
     `windTo` wakes the loop through the sim, but it wakes it BEFORE this
     render commits, so that frame measures the word the press replaced. The
     dates hang from the word and the word has just changed width, so the
     measurement has to happen on the far side of the commit — which is
     exactly what an effect on the reading is. Without it the anchor is
     correct only if the loop happens to still be running when React gets
     round to the DOM, and the world is deliberately built to stop running the
     moment nothing is happening. */
  /* BEFORE PAINT, NOT AFTER IT. The dates mount when they open, and a plain
     effect would show them one frame at the stylesheet's guess and then jump
     them under the word — the world moving without anybody moving it. A
     layout effect measures and writes inside the same commit, so the list has
     never been anywhere but where it belongs. */
  useLayoutEffect(() => {
    simApiRef.current?.hangRail();
  }, [parkedAt, timeOpen]);

  /* ---------------- the reading panel ----------------
     A focused orb's information appears BESIDE it: a small panel that cross-
     fades in, one size, anchored to the orb. Nothing slides, nothing is
     dragged, nothing snaps — reading one saved thought is not an event.

     It appears ONCE AND WHOLE. The orb lights the instant it is tapped (that
     is the canvas, and it is immediate), the detail is fetched, and only when
     the whole content tree can be rendered in one pass does the panel fade
     in. Nothing swaps, grows or reflows under the reader afterwards. */

  const hasPanelRef = useRef(false);
  hasPanelRef.current = panel !== null;
  panelOpenRef.current = panelOpen;

  /* The one thing the card's remount key was doing that mattered: a long
     memory read to its foot must not hand its scroll position to the next
     one. The element persists now (that is what ended the blink), so the
     reset is said out loud instead of inherited from a fresh node. */
  useEffect(() => {
    panelRef.current?.scrollTo?.({ top: 0 });
  }, [panel?.id]);

  useEffect(() => {
    /* another memory (or none) is selected: every read still out for the
       last one is no longer the panel's (see `retryPanelDetail`) */
    panelReadTokenRef.current += 1;
    if (!selectedId) {
      setPanelOpen(false);
      if (!hasPanelRef.current) return undefined;
      const id = window.setTimeout(() => setPanel(null), 200);
      return () => window.clearTimeout(id);
    }
    /* A ROOM ORB BELONGING TO ANOTHER MEMBER TOOK THE FIRST BRANCH HERE, and
       the rule was that the 180-character preview WAS the whole panel: the
       full text of somebody else's save is not ours to fetch, so nothing was
       missing and nothing loaded. Gone with rooms (founder, 2026-10-12: "방
       없애"). Every orb this can select is now this account's own, so every
       path below fetches for real. */
    const detached = detachedRef.current;
    if (detached?.ball.id === selectedId && detached.wall === spaceKey(atWallRef.current)) {
      setPanel({ id: selectedId, detail: detached.detail, partial: false }); setPanelOpen(true);
      return undefined;
    }
    /* A MEMORY KEPT A MOMENT AGO IS ALREADY WHOLE. You typed every word of
       it, so there is nothing to fetch and nothing missing — `partial` stays
       false, because this panel is not a degradation, it is complete. Once
       the keep has come back carrying a signal id there is a real reading
       behind it, and the branch below loads that instead. */
    const ownBall = ballsRef.current?.byId.get(selectedId) ?? null;
    if (ownBall?.local === true && ownBall.sigId === undefined) {
      setPanel({ id: selectedId, detail: null, partial: false });
      setPanelOpen(true);
      return undefined;
    }
    /* AND A FIXTURE MEMORY IS WHOLE FOR THE SAME REASON. There is no reading
       behind it and no server to fetch one from, so nothing is missing:
       `partial` stays false, or the panel would print "couldn't load the
       rest" under text that is all of it. */
    if (offlineRef.current) {
      setPanel({ id: selectedId, detail: null, partial: false });
      setPanelOpen(true);
      return undefined;
    }
    /* a save kept in this session fetches by its real signal id — the ball
       keeps the id it was born under. (A room orb of your own resolved
       through the same `sigId` and was the other half of this line.) */
    const fetchId = ownBall?.sigId ?? selectedId;
    /* Already in hand (the background sweep, or the warm-up fired on
       pointerdown): the panel appears in the same commit as the selection —
       no wait at all, and still one single appearance. */
    const cached = detailsRef.current.get(fetchId);
    if (cached) {
      steppingRef.current = false;
      setPanel({ id: selectedId, detail: cached, partial: false });
      setPanelOpen(true);
      return undefined;
    }
    /* otherwise: whatever was open leaves at once, and nothing takes its
       place until the new content is complete.

       EXCEPT WHILE STEPPING, WHICH IS THE SAME CARD (founder's recording,
       2026-08-25: "don't make card blink when switching"). Closing and
       reopening is right when a DIFFERENT memory is opened out of the field —
       that is a new appearance, and the animation says so. Paging with the
       carets is not: the card is a frame you are turning pages inside, the
       carets live in its own foot, and taking the whole object away and
       bringing it back between pages reads as a blink. The old words stay up
       until the new ones land, and only the contents change. */
    /* AND NEITHER IS MOVING TO ANOTHER MEMORY BY ANY OTHER ROUTE. The
       carets stopped blinking on 2026-08-25; tapping another orb and walking
       with the reach's arrows still closed and reopened the card on every
       move — the same page-turn, still blinking (founder, 2026-08-27: "dont
       make card blink every time i move to another inspiration"). The rule
       is the state, not the gesture: a card already up stays up, whatever
       moved the selection. The appearance animation belongs to appearing —
       from nothing, and back to nothing. */
    if (!steppingRef.current && !panelOpenRef.current) setPanelOpen(false);
    let done = false;
    let cancelled = false;
    const show = (detail: InspirationDetail | null, pending = false) => {
      if (done) return;
      done = true;
      steppingRef.current = false;
      window.clearTimeout(timer);
      setPanel({ id: selectedId, detail, partial: detail === null, pending });
      setPanelOpen(true);
    };
    /* the network is not allowed to hold a reading hostage: at two seconds
       the panel appears partial — "Couldn't load the rest", with Try again —
       and from then on THIS read's answer is ignored (dev's rule): Try again
       is the way on, and a late first answer could otherwise land over a
       retry's or over words just kept. */
    const timer = window.setTimeout(() => show(null), 2000);
    loadDetail(fetchId).then((detail) => {
      if (cancelled) return;
      show(detail);
    });
    return () => {
      done = true;
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedId, loadDetail]);

  /* TRY AGAIN, for a panel whose full read failed. The same read the effect
     above makes, by the same id rule, landing on the panel only if it is
     still the memory that asked. */
  const retryPanelDetail = useCallback(() => {
    const id = panel?.id;
    if (!id) return;
    /* ONE CURRENT REQUEST PER PANEL. Each Try again takes a new token; a
       save (`onMemoryKept`) or selecting another memory moves the token on,
       so an outstanding read's answer is applied only while it is still the
       latest thing asked of this panel. */
    const token = ++panelReadTokenRef.current;
    const fetchId = ballsRef.current?.byId.get(id)?.sigId ?? id;
    setPanel((p) => (p && p.id === id ? { ...p, pending: true } : p));
    /* A FRESH REQUEST, NOT THE ONE THAT HUNG: `loadDetail` shares a read in
       flight, so a hung first read would answer every Try again too. */
    detailPendingRef.current.delete(fetchId);
    /* and bounded: a retry that hangs too ends as "Couldn't load the rest"
       again (its hung entry dropped, so the next Try again is fresh) rather
       than "Opening…" for ever */
    const read = loadDetail(fetchId);
    const limit = new Promise<null>((give) => window.setTimeout(() => {
      if (detailPendingRef.current.get(fetchId) === read) detailPendingRef.current.delete(fetchId);
      give(null);
    }, RETRY_READ_LIMIT_MS));
    void Promise.race([read, limit]).then((detail) => {
      if (panelReadTokenRef.current !== token) return;
      /* a failed retry never takes away a full detail already on the card,
         nor calls it partial: the failure line is only for a card that does
         not have the full text */
      setPanel((p) => {
        if (!p || p.id !== id) return p;
        if (detail) return { id, detail, partial: false };
        return p.detail ? { ...p, pending: false, partial: false } : { ...p, pending: false, partial: true };
      });
    });
  }, [panel?.id, loadDetail]);

  /* Placement is the stylesheet's now: the panel opens in the middle of the
     frame, always (founder, 2026-08-24). It used to be solved from the orb
     and placed beside it, which put the same thing in a different place on
     every tap — see the note on `.jar-panel`. `simApi.place()` survives for
     the sim's own use; nothing in the page asks it where to put a panel. */

  /* The companion's line is a whisper, not a status bar: it goes after 4s.
     "Saved", and that a save waits, stay until a press (`overLine`). */

  /* THE EVIDENCE INDEX HAS NO CHANGE SIGNAL ANY MORE, because it no longer
     changes after load. `provTick` was how React was told the ref had been
     topped up, and the only writer was the lazy fetch the sky's `focusOn`
     triggered; the eager build at load is what fills it now, before any memo
     below first runs. It was briefly kept as a constant so the dependency
     lists still named it — but a constant in a dependency array is a
     dependency that can never fire, which reads as a signal and is not one. */
  /* whether the poster is showing what it was built from */
  const [posterAsk, setPosterAsk] = useState(false);
  /** Which ground in the poster's standing-on band is being asked about —
      its verdict row belongs to it, exactly as `focusCandId` gives the sky's
      pattern its own. Closing the band lets it go. */
  const [groundAsk, setGroundAsk] = useState<string | null>(null);
  useEffect(() => {
    if (!posterAsk) setGroundAsk(null);
  }, [posterAsk]);

  /* A DOC COMMENT FOR `grounds` STOOD HERE AND IS DELETED, which is a note
     about tombstones rather than about rooms. The deletion on 2026-10-12
     replaced the CODE with the tombstone just below and left the original
     doc block above it untouched, so the file carried the same argument
     twice: once in the present tense, saying the row of names is how you
     change whose ground you are on, and once immediately underneath saying
     it is gone. A reader scanning for whether a feature exists reads the
     first one. When code goes, its doc comment goes with it or it becomes
     the most convincing possible lie about the file. Everything the block
     said is in the tombstone below, in the past tense, where it belongs. */
  /* ═══ WHOSE GROUND YOU ARE STANDING IN — GONE WITH THE ROOM ════════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     `grounds` built the row of names under a room's wall, and its own header
     recorded the decision it replaced: this was a LEGEND once — five hues
     poured into one field and a colour key beside it — and the mixture asked
     a reader to separate five people's memories before they could read any
     of them. It could not repay that work, because a room's ground is
     structurally incapable of explaining its sky: the wall query stopped at
     shares, so a member saw the pattern somebody arrived at and never the
     captures behind it. So the ground became ONE person's, yours by default,
     and this was how you changed whose. You were always first and had no
     swatch — you are the warm white the whole world is drawn in, and a
     colour chip for yourself would have implied you were one option among
     five rather than the ground the others are read against.

     Hues came from `hueByOwnerRef`, written where the sprites are tinted so
     that a name and the orbs it switched to could not disagree. That ref
     survived empty while `canvas/simulation.ts` still wrote it; both the
     write and the ref went on 2026-10-15. */

  /* `standing` IS GONE: whose ground was under you, null meaning yours.
     Travelling to another wall put you back in your own, because standing in
     someone else's ground was a thing you did in a room and did not follow
     you out of it. The effect that reset it ran on `wallKey` and reset THE
     LABEL only — the loop resets its own ground in `arriveColumn`, because
     this fired while the column was still sliding and a settle at that
     moment left the whole field inactive. All of it goes with rooms
     (founder, 2026-10-12: "방 없애"); there is one ground on every wall left
     and it is that wall's own. */
  /* `standIn` IS GONE. It was the press on one of those names: release the
     focus, remember whose ground this is, tell the loop to stand in it, drop
     to the ground, and write the member into the address so the view was
     bookmarkable. `openGroupMemberRef` stayed as a no-op while the loop
     declared it and called it from a pressed avatar — a press on company
     that no longer existed — and went on 2026-10-15, along with the loop's
     own `SimApi.standIn`, which by then was a verb with no caller on either
     side of the boundary. */
  /* `groundsLit` AND `GROUNDS_LIT_MS` ARE GONE WITH THE BAND THEY LIT. The
     class was removed rather than animated out — the rows carried an opacity
     transition already, so dropping the class WAS the settle, on the curve
     everything else here uses. Its effect keyed on `wallKey` and not on the
     array, deliberately: the array's identity changed whenever a room's
     field was refetched, and re-lighting a corner because a background
     request landed is the world moving on its own. */
  /**
   * WHAT THE POSTER RESTS ON — THE SAME QUESTION, ONE LAYER UP.
   *
   * A top of mind is the loudest claim in the product: one sentence, set
   * largest, presented as who you are becoming. Until now it was the only
   * claim with NO way to ask where it came from — you could interrogate a
   * pattern in the sky but not the sentence the whole wall is built around,
   * which is exactly backwards.
   *
   * The chain runs entry → the signals it cites → the memories those
   * signals were read from. Deduplicated by memory, because the interesting
   * fact is "four memories produced this", not "one memory was counted twice
   * through two signals"; the first quote wins, since that is the span the
   * first citing pattern actually read.
   *
   * An agent's wall answers the same question from its own stack: its board
   * names the memories it was grounded in directly.
   */
  const posterReviewSignalIds=useMemo(()=>{
    if(atWall.kind!=='self')return [];
    const lead=notes?.find(row=>row.pinned)??notes?.[0];
    return lead?.citedSignals.map(row=>row.id).filter(id=>(reviewEvidenceBySignal.get(id)?.length??0)>0)??[];
  },[atWall,notes,reviewEvidenceBySignal]);
  const posterChain = useMemo<Evidence[]>(() => {
    const out: Evidence[] = [];
    const seen = new Set<string>();
    if (atWall.kind === "agent") {
      const a = (agents ?? []).find((x) => x.agent.id === atWall.id);
      const byId = new Map((a?.inspirations ?? []).map((cap) => [cap.id, cap] as const));
      for (const id of a?.direction.current?.groundedIn ?? []) {
        const cap = byId.get(id);
        if (!cap || seen.has(id)) continue;
        seen.add(id);
        out.push({
          signalId: "",
          inspirationId: id,
          preview: cap.textPreview,
          quote: cap.quote ?? null,
          /* the agent cache does not carry the server's span verdict yet, so
             the quote renders unlit — a worse card and never a false one */
          quoteSource: null,
          reason: null,
          createdMs: Date.parse(cap.capturedAt) || 0,
        });
      }
      return out;
    }
    /* A ROOM'S CHAIN STOPPED AT THE STATEMENT, AND THAT WAS THE POINT.
       Sharing into a room sent the statement and nothing under it — the
       memories stayed on their author's own wall. So a room's board could
       honestly name the shared statements that fed it and WHO said each one,
       and it could not name anyone's raw inspirations. That was a privacy
       boundary rendered as a shorter chain, not a missing feature: a room
       that could show you the memories behind someone else's statement would
       have broken the promise the share note made. Gone with rooms (founder,
       2026-10-12: "방 없애"). */
    /* your own wall */
    const board = notes ?? [];
    const lead = board.find((e) => e.pinned) ?? board[0];
    if (!lead) return out;
    for (const cite of lead.citedSignals)
      for (const e of evidenceBySignalRef.current.get(cite.id) ?? []) {
        if (seen.has(e.inspirationId)) continue;
        seen.add(e.inspirationId);
        out.push(e);
      }
    return out;
  }, [atWall, agents, notes, citations]);

  /**
   * THE GROUNDS THEMSELVES, AND WHOSE LIGHT EACH HOLDS.
   *
   * The chain above flattens to memories; this is the layer it walks
   * through — the patterns the poster's sentence stands on. Each carries its
   * ratified standing: full ink where the person has answered (a verdict, a
   * star), dim where only the machine believes it. One glance separates
   * "what we have agreed about me" from "what it currently thinks", and the
   * dim ones are the recalibration queue — answering them is the existing
   * gesture, up in the sky. goals/the-legible-loop.md Phase 4.
   *
   * The served flag is the record's truth at load; the union with this
   * session's own verdicts is what lets the light move in the same beat as
   * the answer, before any refetch. Your own wall only: a room's board
   * stands on shared statements (its chain says who said each), and an
   * agent's board grounds itself in its own memories.
   */
  const posterGrounds = useMemo<
    Array<{ id: string; statement: string; statementRevision?: string; answered: boolean; locked: boolean; contested: boolean }>
  >(() => {
    if (atWall.kind !== "self") return [];
    const board = notes ?? [];
    const lead = board.find((e) => e.pinned) ?? board[0];
    if (!lead) return [];
    return lead.citedSignals.map((cited) => ({
      id: cited.id,
      statement: cited.statement,
      contested: cited.contested,
      answered: cited.answered || verdicts.has(cited.id),
      /* CARRIED SO THE DOOR SWINGS BOTH WAYS. `answered` is true for a
         reworded signal AND for one that was given a verdict, which is right
         for deciding what the poster still asks about and useless for deciding
         what can be handed back. Only a locked one has words to return. */
      locked: cited.locked,
    }));
  }, [atWall, notes, verdicts]);

  /**
   * SALIENCE, SET IN LIGHT.
   *
   * The server names the span it read (`quote`) inside the memory's text
   * (`preview`). Rendering the quote alone would lose the sentence it lived
   * in — you would learn WHAT was read but not what surrounded it, which is
   * most of what makes a quote fair. Rendering the whole preview evenly loses
   * the pointer. So: the whole sentence, with the read span in full ink and
   * the rest dimmed to the same value the world dims an untended memory to.
   *
   * Only a VERIFIED span may light. The server now vouches for a quote by
   * naming whose words it is (`quoteSource`): the person's own, or the page
   * behind their link — different claims, never lit alike, so the page's
   * words carry a quieter mark and say so on hover. A quote with no source
   * predates verification, and lighting it would put words in the person's
   * mouth at the exact moment this panel claims to show receipts
   * (docs/known-issues.md H2 was exactly that bug) — so it renders as the
   * plain preview, a worse card and never a false one.
   */
  const salience = useCallback((e: Evidence): JSX.Element => {
    const full = e.preview ?? "";
    const q = (e.quote ?? "").trim();
    if (!q || e.quoteSource === null) return <>{full}</>;
    if (e.quoteReflectionId) return <>
      <span className="jar-label">{say("worldFromReflection")} · </span>
      <mark className="jar-prov-lit">{q}</mark>
    </>;
    const lit =
      e.quoteSource === "enrichment" ? "jar-prov-lit jar-prov-lit--page" : "jar-prov-lit";
    const said =
      e.quoteSource === "enrichment"
        ? "a sentence from the page you saved, not your own words"
        : "a sentence that is really in your record";
    const at = full.indexOf(q);
    if (at < 0)
      return (
        <mark className={lit} title={said}>
          {q}
        </mark>
      );
    return (
      <>
        {full.slice(0, at)}
        <mark className={lit} title={said}>
          {full.slice(at, at + q.length)}
        </mark>
        {full.slice(at + q.length)}
      </>
    );
  }, []);

  /* THE CHOSEN GROUND, WHOLE. The evidence row carries a preview — enough to
     show which words did the reading, never enough to be the memory. The
     right pane asks for the memory itself, once per selection, and says so
     while it is on its way rather than rendering a shorter version of the
     truth. */
  /* PICKING THE SAME GROUND AGAIN DID NOTHING after a failed fetch: the pick
     did not change, so the effect below never ran and "couldn't fetch it"
     stood for good. This is the second ask — bumped by the pane's own Try
     again and by pressing the failed row again. */
  const [provRetry, setProvRetry] = useState(0);
  useEffect(() => {
    if (!prov || provPick === null) {
      setProvFull(null);
      return undefined;
    }
    let dead = false;
    const reflectionId = prov?.rows.find((row) => row.inspirationId === provPick)?.quoteReflectionId;
    setProvFull(null);
    loadInspiration(provPick)
      .then((full) => {
        if (!dead) setProvFull({ id: provPick, text: reflectionId
          ? full.reflections.find((row) => row.id === reflectionId)?.answer ?? say("worldReflectionUnavailable")
          : full.text });
      })
      .catch(() => {
        /* the left pane still holds the span that was read, which is the
           claim this room exists to back; the right pane says it could not
           fetch the rest rather than pretending the preview is the whole */
        if (!dead) setProvFull({ id: provPick, text: "" });
      });
    return () => {
      dead = true;
    };
  }, [provPick, prov?.rows, say, provRetry]);

  const panelId = panel ? panel.id : null;

  /**
   * HOW MANY MEMORIES ARE IN THE GROUND YOU ARE STANDING OVER.
   *
   * It read `inspirations.length` — the VIEWER's own archive — on every wall,
   * so standing in a room or on an agent's wall the count said how many
   * things you had kept, printed under somebody else's ground, next to a
   * caret that takes you down into that ground (founder, 2026-08-25: "30
   * inspirations shouldn't be hardcoded and reflect the number of balls in
   * the ground per wall"). Not hardcoded, but wrong in the way that matters:
   * a number beside a door has to describe what is behind the door.
   *
   * Each wall's ground has its own source, and they are the two the loop
   * itself pours from — your archive and the agent's own captures. There was
   * a third, a room's pooled field, and the number over its door was the
   * subject of one of this file's better corrections: see the tombstone in
   * the branch below.
   */
  const wallCount = useMemo<number>(() => {
    if (atWall.kind === "agent") {
      const a = (agents ?? []).find((x) => x.agent.id === atWall.id);
      return a?.inspirations.length ?? 0;
    }
    /* A ROOM'S DOOR COUNTED ONE MEMBER'S GROUND, not the room's. It counted
       the whole pooled field until 2026-08-28, when the founder stood in a
       room holding three memories, none of them theirs, and read "3
       INSPIRATIONS" over an empty ground. `space/ground-count.ts` carried
       that argument and is deleted with rooms. */
    return inspirations?.length ?? 0;
  }, [atWall, agents, inspirations, auth?.profile?.id]);

  /* `wallTotal` went with the door that printed it. It existed so that
     "N inspirations" could say both the number in the ground and the number
     in the archive when they disagreed — a careful fix to a control that
     should not have been printing a number at all. */

  /**
   * HOLDING SOMETHING UP IN FRONT OF THE WORLD.
   *
   * Founder: "for your inspirations, after I click on it, I feel like I'm
   * lost how to go back to the previous screen... maybe for your
   * inspirations, this should just be a modal that you can escape to go back
   * to your top of mind."
   *
   * It goes through the world's own history writer rather than a bare
   * navigate, which is the difference between an overlay and a page. The
   * pathname does not change — only a parameter on it — so this component
   * never unmounts, the camera stays exactly where it was, and dismissing is
   * a return rather than a trip somewhere else. See `ViewOpen` in
   * `lib/view-location` and `closeOpen` in `lib/use-view-navigation`.
   */
  /* ONE IMMEDIATELY COMMITTED RESPONSE, not persistent or cross-owner memory.
     It moved here with the conversation: `createConversation` returns the row
     holding the first question, and re-reading it over the network would show
     an empty transcript for a beat after a person has just watched their own
     words land. Cleared the moment the owner or the conversation changes, so
     one account can never see another's committed question. */
  const committedTalk = useRef<CommittedTalk|null>(null);
  useEffect(()=>{committedTalk.current=arrives(committedTalk.current,viewNavigation.view?.conversationId);});

  /**
   * ═══ THE FOUR PLACES ARE PLACES, SO YOU MOVE — YOU DO NOT STACK ═════════
   *
   * Founder: "If I click on inspiration, then chat, then inspiration, then
   * chat, then I have to close it four times before seeing the now. Like,
   * are you not moving the pages and opening modals instead? You should move
   * the pages."
   *
   * Exactly what was happening, and the arithmetic is simple. Every press
   * here PUSHED a history entry, and `closeOpen` walks back ONE — so four
   * presses built four entries and the close undid them one at a time.
   * `openFrom` had carried the world's address forward correctly all along;
   * the depth was the problem, not the memory.
   *
   * A DESTINATION REPLACES A DESTINATION. The four are peers in a bar at the
   * bottom of the screen, which is the one arrangement every person already
   * has a model for: moving between tabs does not deepen anything, and
   * leaving gets you out from wherever you happen to be standing. So the
   * depth from the world is always exactly one, `navigate(-1)` is both a
   * true return AND a single press, and the browser's own Back keeps
   * agreeing with Escape and with the close — which is the property the
   * history-based dismissal was chosen for in the first place.
   *
   * AND A CONVERSATION IS ONE OF THE THINGS IT REPLACES. The dock stands on
   * an open chat now, which it did not before, so these rows became
   * reachable from a state they had never been pressed in: `open` would have
   * been set with `conversationId` still beside it — two surfaces on screen
   * at once — and the `null` row returned on its first line, so "Now" was a
   * lit, labelled, dead control. That is the sixth time a handler here has
   * not matched a state it could be pressed in; this one was born in the
   * same change that made it reachable.
   */
  /**
   * Whether you are standing somewhere other than the world, which is the
   * whole of the question "does this press move me, or deepen me".
   *
   * `compose` BELONGS IN HERE AND WAS LEFT OUT, and the founder found it
   * twice: "bottom bar seems to be opening on top of things rather than
   * switching the pages", and then exactly — "if I click on inspirations,
   * then chat, then new inspiration, then new chat, and then click now, I
   * have to click now like four times to actually get there."
   *
   * Four surfaces, four presses, because the notepad was the one place this
   * predicate did not recognise as being away from the world. Everything
   * that opens from a destination REPLACES it, so the depth from the world
   * stays one and a close is one press — except the notepad, which pushed,
   * and then every surface opened after it pushed on top of that. Each
   * press of Now then walked back exactly one entry, through the whole
   * chain, which is what being made to press it four times IS.
   */
  const standingAway = (view: ViewLocation | null | undefined) =>
    Boolean(view?.open || view?.conversationId || view?.compose);

  const openOverHome = useCallback((what: ViewOpen | null) => {
    const nav = viewNavigationRef.current;
    /* `null` IS YOUR TOP OF MIND, which is the world itself — so that row
       puts down whatever is held up rather than navigating anywhere. It is
       why pressing it cannot strand you, which is the whole of the founder's
       "I didn't realise clicking on top of mind would leave me there".
       WHATEVER is held up: a destination, or a conversation, which have
       separate closes because they have separate addresses. */
    if (what === null) {
      if (nav.view?.open === 'principles' || (nav.view?.principleId && !nav.view.conversationId)) { nav.closeToHome(); return; }
      if (nav.view?.conversationId) nav.closeConversation();
      /* THROUGH `leaveOpen`, not through `closeOpen`: this is the same exit
         the bar's Now row takes, and it is reachable with a saved note open
         (the page menu's own top-of-mind row arrives here). */
      else if (nav.view?.open) leaveOpen();
      return;
    }
    /* AND THE NOTEPAD IS PUT DOWN. Same rule in the other direction: a place
       and the note you were writing cannot both be the place you are. The
       draft is untouched — `closeComposer` keeps the words, and the archive's
       own new-note button opens straight back onto them. */
    nav.write(
      { ...(nav.view ?? EMPTY_VIEW), open: what, compose: false, conversationId: null,
        ...(nav.view?.conversationId ? { principleId: null } : {}) },
      standingAway(nav.view) ? { replace: true } : {},
    );
  }, [leaveOpen]);

  /**
   * AND A CONVERSATION IS A PLACE, ON THE SAME TERMS.
   *
   * It wants its own function only because it writes a different parameter;
   * the rule is `openOverHome`'s and must not be restated. Reached from the
   * chats list, it REPLACES that list rather than sitting on top of it —
   * which is what makes "Now" one press from inside a chat instead of two,
   * and the chat's own close one press instead of landing you back on the
   * list you were trying to leave.
   *
   * WHAT PAYS FOR IT: the browser's Back from a conversation reaches the
   * world rather than the chats. The step back to the list is a visible
   * chevron on the surface itself, which is what Law 2 asks for and what
   * browser Back explicitly is not — "a list is not an exit. Browser Back is
   * not an exit."
   */
  const openTalk = useCallback((id: string | null, principleId: string | null = null) => {
    /* A CHAT OPENED BY ADDRESS CARRIES NO ONE ELSE'S SUBJECT (2026-12-28). An
       opener is matched to the chat by id, and an unsent chat from a line
       has id null, the same as any new chat. The paths that open ON
       something (`chatOn`, the review's Chat) write the address themselves
       and never come through here, so a subject cannot ride along from the
       chat before. */
    chatOpener.current = null;
    const nav = viewNavigationRef.current;
    nav.write(
      { ...EMPTY_VIEW, wallId: atWallRef.current.kind === 'agent' ? atWallRef.current.id : null, conversationId: id ?? 'new', principleId: id ? null : principleId },
      standingAway(nav.view) ? { replace: true } : {},
    );
  }, []);
  const menu = usePageMenu(locale, auth?.account?.id, null, openOverHome);

  /**
   * THE REACH — the ground, addressable without a pointer.
   *
   * An orb is painted pixels. It has no `tabindex`, no element and no DOM
   * proxy, so Tab has nothing to land on and a reader is not told a field
   * exists — measured in `docs/audits/by-keyboard-2026-08-26.md`, which found
   * the chrome excellent (eight stops, all named, all visibly focused, the
   * mouth fully usable with keys) and then found this:
   *
   *     a person who cannot use a pointer can put memories IN
   *     and cannot get a single one back OUT.
   *
   * For a product whose promise is that it keeps what you give it, that is the
   * central act missing, not a rough edge on the way to it.
   *
   * The audit named two credible fixes and declined to choose between them: a
   * DOM list behind the door — the archive as text, the canvas demoted to one
   * view among two — or roving focus on the canvas, which keeps the world
   * whole. This is the second. A list of saves is the shape this product spent
   * its whole evolution retiring, and light is its only meaning channel, so
   * the keyboard belongs IN the world with the light following it rather than
   * beside the world in a column of text.
   *
   * So: one tab stop for the entire ground, arrows to move along it, and the
   * ordinary `select` on the way — which lights the orb, leans the companion
   * toward it and opens the panel beside it, exactly as a tap does. The
   * keyboard is not given a second, quieter version of the act.
   *
   * NEWEST FIRST, which is not the field's own order. The field lays memories
   * down oldest-first so its layout never moves; a person reading their
   * archive starts at what they last kept. Nothing is being sorted twice —
   * this is a reading order over the same ground.
   */
  const reachable = useMemo<Array<{ id: string; label: string }>>(() => {
    const clean = (text: string) => text.replace(/\s+/g, " ").trim();
    if (atWall.kind === "agent") {
      const a = (agents ?? []).find((x) => x.agent.id === atWall.id);
      return (a?.inspirations ?? [])
        .slice()
        .sort((x, y) => Date.parse(y.capturedAt) - Date.parse(x.capturedAt))
        .map((m) => ({ id: m.id, label: clean(m.textPreview) }));
    }
    /* A ROOM'S GROUND WAS REACHABLE TOO, and the rule it followed is worth
       keeping: each row said WHOSE memory it was out loud, because on a
       room's ground that fact was carried by a per-member hue and a hue is
       not readable aloud. Gone with rooms. */
    return (inspirations ?? [])
      .slice()
      .sort((x, y) => y.capturedMs - x.capturedMs)
      .map((m) => ({ id: m.id, label: `${clean(shownPreview(locale, m.preview))}${m.reflectionCount > 0 ? `, ${say("worldReflected")}` : ""}` }));
  }, [atWall, agents, inspirations, locale, say]);

  /**
   * Where the reach is standing. Null until a key is pressed or an orb is
   * tapped — a cursor that appeared before anybody asked for one would be the
   * world moving without the user, which it never does.
   */
  const [reachId, setReachId] = useState<string | null>(null);

  /**
   * THE CURSOR IS THE KEYBOARD'S, AND ONLY THE KEYBOARD'S.
   *
   * This began as an effect — `if (selectedId) setReachId(selectedId)` — so
   * that tapping an orb and then tabbing in would carry on from the memory
   * already open. It made the world's selection authoritative over the
   * cursor, and the world has its own reasons to release and re-select: a
   * travel, a wind of the dial, an orb leaving the ground under you. The
   * cursor jumped back under the arrows, intermittently, which is the worst
   * version of an input bug — it works while you are watching it.
   *
   * So the handoff happens ONCE, when focus arrives, and nothing after that
   * moves the cursor except the person moving it.
   */
  const onReachFocus = useCallback(() => {
    setReachId((cur) => cur ?? selectedIdRef.current);
  }, []);

  /**
   * ARRIVING SOMEWHERE KEEPS YOUR PLACE.
   *
   * The world's ways are real buttons — `philosophies & values` takes you up
   * into the sky, the count under the door takes you down into the ground —
   * and each of them only exists in the place you left. Press one and it
   * unmounts on arrival, so the browser has nothing to hold focus on and
   * drops it to the document.
   *
   * Nothing on screen shows this. A person using a pointer never notices. A
   * person using the keyboard presses Enter on `philosophies & values`,
   * arrives in the sky, presses Tab — and starts again from the very top of
   * the page, having lost every stop they walked through to get there. Every
   * travel in the world costs them their place, in a product whose whole
   * shape is travel. Measured by `e2e:by-keyboard`: focus landed on `(the
   * document)`.
   *
   * So a place that has just been arrived in takes the focus that its own way
   * in dropped. Only when focus was actually LOST — `document.activeElement`
   * back on the body — because a person who is typing in the mouth or reading
   * a card has not lost anything and must not have it taken.
   *
   * WHAT EACH PLACE HANDS IT TO is the thing that place is for: the sky's one
   * way back down, and — in the ground — the ground itself, whose label says
   * where you are and which keys read it. Not the way back up: you came down
   * to be among your memories, and the first thing Tab offers should not be
   * the exit.
   */
  /**
   * WAS THE LAST THING THEY DID A KEYPRESS?
   *
   * The arrival focus below exists for people travelling by keyboard, and for
   * them only. Handing a chrome button focus after a POINTER click is worse
   * than useless: the button then holds focus silently, and the next Space —
   * which is what a person presses to scroll — activates it. A dialog opens
   * that nobody asked for, from a control they are not looking at, and it
   * reads as the world doing things on its own.
   *
   * (Founder, 2026-08-27, on a modal appearing unbidden. Exactly one code path
   * opens that dialog and it is a click handler, so something was clicking it.
   * A focused button and a scroll are enough.)
   */
  const lastInputWasKeyRef = useRef(false);
  useEffect(() => {
    const key = () => {
      lastInputWasKeyRef.current = true;
    };
    const point = () => {
      lastInputWasKeyRef.current = false;
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", point, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", point, true);
    };
  }, []);

  const arrivedFromRef = useRef<string | null>(null);
  useEffect(() => {
    if (phase !== "ready") return undefined;
    const place = `${inSky ? "sky" : inField ? "ground" : "wall"}:${atWall.kind}:${atWall.id}`;
    const came = arrivedFromRef.current;
    arrivedFromRef.current = place;
    /**
     * THE FIRST PLACE IS NOT A PLACE YOU ARRIVED IN.
     *
     * Without this, opening WAKA is itself an "arrival": the world becomes
     * ready standing at the wall with focus on the body, and the rule below
     * would hand it to the door — so the first Tab of a fresh visit would
     * start two thirds of the way down the chrome, skipping the poster and
     * the mouth, and the world would have moved something before the person
     * touched anything. Nothing is dropped on first paint because nothing was
     * held; there is nothing to give back.
     */
    if (came === null || came === place) return undefined;
    /* after the arrival paints: the chrome of the new place mounts in the
       same commit that flips these flags, but the browser has not yet settled
       focus from whatever unmounted */
    /* the whole point is a keyboard journey that keeps its place; a pointer
       journey never lost one, and giving it focus arms a button nobody is
       looking at */
    if (!lastInputWasKeyRef.current) return undefined;
    const id = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      const want = inSky ? ".jar-up--down" : inField ? ".jar-reach" : ".jar-saved";
      const el = document.querySelector<HTMLElement>(want);
      /* `preventScroll`, because the ground's reach is a clipped one-pixel box
         and scrolling the page to it would move the world under somebody who
         only pressed a key */
      el?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(id);
    /* `atWall` too: walking sideways to a neighbour closes the menu you walked
       through, which unmounts the button you were standing on. Same dropped
       focus, same fix — the wall you arrive at takes it. */
  }, [inSky, inField, phase, atWall]);

  const onReachKey = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const list = reachable;
      if (list.length === 0) return;
      /* THE REACH OWNS THE KEYS IT TAKES. The world's own listener sits on
         `window` and now also steps the open card on left/right (founder,
         2026-08-27), so a key answered here would otherwise be answered
         twice and land two memories away. The keys it deliberately does NOT
         take — up, down, space — still pass through untouched, which is the
         whole one-axis-per-meaning rule. */
      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "Home" ||
        e.key === "End" ||
        e.key === "Enter"
      ) {
        e.stopPropagation();
      }
      const at = list.findIndex((m) => m.id === reachId);
      const go = (i: number) => {
        const next = list[Math.min(list.length - 1, Math.max(0, i))];
        if (!next) return;
        setReachId(next.id);
        /* `select` is the whole act, and it is the same one a tap runs: the
           orb lights, the companion leans, the panel opens beside it. It
           refuses an orb that is not on this ground right now — a memory the
           dial has wound past has not happened yet, and cannot be read. */
        simApiRef.current?.select(next.id);
      };
      /**
       * LEFT AND RIGHT, NEVER UP AND DOWN — and this is a lesson, not a
       * preference. The first version read the ground with every arrow, and
       * ↑/↓ are how the WORLD moves between its sections. The reach holds
       * focus once you arrive in the ground (that is what makes it reachable
       * at all), so a person travelling up and down had every second press
       * swallowed by the reading — a card opening over and over, apparently
       * on its own (founder, 2026-08-27: "why does this modal keep appearing
       * when i go up and down").
       *
       * One axis per meaning. Vertical belongs to the world and passes
       * through untouched; horizontal reads the ground — the same directions
       * the card's own carets already speak, ‹ into the past and › toward
       * now. Space goes with ↑/↓ for the same reason: it is a scroll key
       * before it is anything else.
       */
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          /* from nowhere, the first press lands on the newest — where
             somebody arriving at their own archive starts — and each press
             after walks into the past, the way the ‹ caret does */
          go(at < 0 ? 0 : at + 1);
          break;
        case "ArrowRight":
          e.preventDefault();
          go(at < 0 ? 0 : at - 1);
          break;
        case "Home":
          e.preventDefault();
          go(0);
          break;
        case "End":
          e.preventDefault();
          go(list.length - 1);
          break;
        case "Enter":
          e.preventDefault();
          /* Enter on the memory already open closes it — `select` toggles, and
             the keyboard gets the same verb the pointer has rather than a
             one-way version of it. */
          go(at < 0 ? 0 : at);
          break;
        case "Escape":
          /* not preventDefault: Escape belongs to whatever else is open too */
          simApiRef.current?.release();
          break;
        default:
          break;
      }
    },
    [reachable, reachId],
  );

  /* ---------------- the mouth ----------------
     The one verb this layout was missing. It says one phrase at rest, becomes
     a plain field when you touch it, and commits on Enter — guarded, because
     the first Enter of a Korean sentence belongs to the IME and not to us.
     The layout moves for it exactly once: an orb is born where the words are
     and falls to its home in the ground below. */

  /**
   * SAVE AS DRAFT IS A DOOR, NOT A STORE (founder, 2026-08-27: "remove
   * minimize and instead say save as draft"). The store already existed —
   * the mouth live-writes every keystroke to this profile's device draft and
   * restores it on arrival, and has since before the drawer. What did not
   * exist was a way OUT that admits the words are kept: minimize held the
   * page half-open, and Escape threw the words away. So the door closes the
   * page and simply does not clear the draft — the words stay in state and
   * in storage, the resting line says a draft waits, and opening the mouth
   * is continuing.
   */
  const openMouth = useCallback(() => {
    setMouthNote("");
    setMouthOpen(true);
    // Capture is an explicit navigation intent. Record it before boot/roster
    // restoration or the world's debounced observer can close the new editor.
    const nav=viewNavigationRef.current;
    /* AND NO ROOM OVER IT. `open` was the one field this list did not clear,
       so pressing a dock row while a room was up left the archive standing on
       the notepad — the two surfaces the founder caught in one screenshot,
       with the dock greyed out between them. The notepad is a place, and
       arriving at a place means leaving the last one. */
    /* REPLACING WHATEVER YOU WERE STANDING ON, for the reason in
       `standingAway`: the notepad is a place you MOVE to, not a depth you
       add, and pushing one made every close after it a step through a
       chain rather than a return to the world. */
    nav.write({...EMPTY_VIEW,...nav.view,section:'top',at:null,compose:true,find:false,open:null,
      inspirationId:null,reflectionId:null,principleId:null,sharePrinciple:false,conversationId:null},
      standingAway(nav.view) ? { replace: true } : {});
  }, []);

  const penInHand = useCallback(() => {
    if (mouthOpen) {
      /* The notepad is already open UNDER whatever overlay asked (the empty
         archive's "save" in Saves): close the overlay first, or the focus
         lands in a field nobody can see. */
      if (viewNavigationRef.current.view?.open) {
        /* …and keep what is already written there: the overlay's "save"
           asks for the notepad, not for a blank one. */
        leaveOpen();
      } else setMouthNote("");
      mouthFieldRef.current?.focus();
    } else openMouth();
  }, [mouthOpen, openMouth, leaveOpen]);
  /** The shortcut returns to the present wall before putting the pen in hand. */
  const startNewInspiration = useCallback((/** Written in for them, when nothing is written yet. */ words?: unknown) => {
    if (typeof words === 'string' && words.trim() && !draftRef.current.trim()) { draftRef.current = words.trim(); setDraft(words.trim()); }
    simApiRef.current?.toTop();
    /* IN THE PRESS ITSELF WHERE THE WALL IS ALREADY HERE (2026-12-29): an
       iPhone raises its keyboard only for a field that takes the caret inside
       the tap. Asked for through state, it came one turn later: the page
       opened with a caret and no keys, and wanted a second tap. */
    if (atNow && !inField && !inSky) { penInHand(); return; }
    if (!atNow && dial) windTo(dial.end);
    setNewInspirationRequested(true);
  }, [atNow, inField, inSky, penInHand, dial, windTo]);
  useEffect(() => {
    if (!newInspirationRequested || !atNow || inField || inSky) return;
    setNewInspirationRequested(false);
    penInHand();
  }, [newInspirationRequested, atNow, inField, inSky, penInHand]);
  /* ═══ A SHARE ARRIVING FROM OUTSIDE ═════════════════════════════════
     `/share` (the phone's share menu, the bookmarklet) left what was shared
     in this tab's session. ANY PAGE ON THE WEB can open `/share` with words
     of its choosing, so it is OFFERED, never taken: the creature says it got
     it, with a short preview, and asks — "Add a note" puts it in the notepad
     (after anything already written there, so into the draft this device
     keeps), "Not this" drops it. Nothing touches the draft before that
     press, and only Save keeps it. The bookmarklet's small window closes
     itself once that save lands. */
  const closeAfterSave = closeAfterSaveRef;
  /* (Where the share may be offered: your own wall, not an agent's, and not
     while home is still opening onto an agent's wall from its address.) */
  const [offeredShare, setOfferedShare] = useState<{ share: WaitingShare; text: string; site: string | null; preview: string; fromBookmarklet: boolean; pictures: InspirationDraftMedia[]; trouble: MessageKey | null; /** Their own chat, or one only they can say is theirs: shown note by note, as the import shows it. */ several: NotesToBring | null } | null>(null);
  /** THE READING'S PLACE IS FREE: nothing else is speaking and the creature is
      on its reading line. An introduction, the week's offer and the reading
      take it in that order, each derived from this one rule. */
  const bubbleFree = !(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing;
  const readingPlaceOpen = bubbleFree && companionPrompt === 'reading';
  /* ═══ "IS THIS YOU?" TAKES THE READING'S PLACE (founder, 2026-12-26) ═══
     A sentence the system wrote about the person is asked here, by the
     creature, one at a time, on opening home (`lib/principle-question.ts`
     holds the rules). THE ORDER: the after-save moment, then this question,
     then the top of mind; since 2026-12-29 the top of mind is first and this
     is a dot behind it. The after-save moment speaks through `charSay`,
     which already closes this place, and a visit in which the person saved
     is done asking: the question is there the next time home is opened.
     Never while typing (`mouthOpen`), never on an agent's wall, never
     offline (the answer could not be saved). */
  const savedNow = charSay === say('worldBubbleKept') || companionPrompt.startsWith('kept:') && !keptStands.some(row => keptKey(row) === companionPrompt && (row.after || row.late));
  /* A SITTING'S GOODBYE IS ONE: after it this visit asks nothing, and does not go on from a yes either. */
  const sittingOver = charSay === say('worldSittingYes') || charSay === say('worldSittingNo');
  useEffect(() => { if (savedNow || sittingOver) { principleVisitDone(askingProfileId); stays.spend('asked'); } }, [savedNow, sittingOver, askingProfileId, stays]);
  const principleAsks = askedPrinciple !== null && !askWaits && notQuite === null && (ownStands ? bubbleFree && companionPrompt === 'asked' : readingPlaceOpen && oneAsk === 'asked' && (heldFirstPlace === null || heldFirstPlace === 'asked'));
  const readingPlaceFree = readingPlaceOpen && !principleAsks;
  /** Nothing WAKA thought stands: it says that it is here, or, not known yet on this device, nothing for a moment. */
  const hereAlone = stillDays && readingPlaceFree && !standingAsAgent && notQuite === null && (!importRun || Boolean(lead || hunch));
  const lineReads = readingPlaceFree && !hereAlone;
  const readsOf = storageScope?.profileId ?? null, readsNow = atWall.kind === 'self' && atNowView && !leadAway && bubbleFree && (companionPrompt !== 'reading' || (hereAlone ? !stillHeld : Boolean(lead || hunch) || heldFirstPlace !== null));
  useEffect(() => { if (!readsOf) return undefined; readsThere(readsOf, readsNow); return () => readsThere(readsOf, false); }, [readsOf, readsNow]);
  const guessSaid = hunch && !hunch.old && !hunchStep && !linesFirst ? hunch : null;
  /** Nothing to press that could be lost. */
  const unheard = useNetworkGone() || offline;
  /* What a later day may open on is what was not read before it (`lines-read`). */
  useLineRead(standingAsAgent ? null : storageScope?.profileId ?? null, leadAway || !atNowView || mouthOpen || charSay ? null
    : lineReads ? leadSaid?.body ?? null : lineBehind?.body ?? null, lineReads, leadSaid?.id);
  const inFront = !standingAsAgent && !leadAway && atNowView && !mouthOpen && !charSay, asksNow = inFront && companionPrompt === 'review' && !harvestQueue[0] ? claimQueue[0]?.statement ?? null : null;
  useStood(storageScope?.profileId ?? null, inFront && !lead && lineReads ? guessSaid?.body ?? null : asksFirst ? asksNow : null);
  useStood(storageScope?.profileId ?? null, asksNow, 'pattern-asked');
  /* A SITTING'S CARD IS THE CREATURE'S BUBBLE (2026-12-27), and the creature
     has one voice: while a card is up nothing else is said over it
     (`sittingCard` closes the creature's own line), a save made by an answer
     is not announced (the card leaving is the answer landing), and the one
     thing that must still be said, that a pick could not be saved, is said
     in the card. */
  const sittingAsks = asking && !(askWaits && asksFirst) && !(asksHere && offeredShare) && !mouthOpen && !harvestWhy && !turning;
  const sittingCard = sittingAsks && Boolean(harvestQueue[0] || claimQueue[0] && !saveHolds);
  const introSays = atDoor && (ownStands ? bubbleFree && companionPrompt === 'visit' : readingPlaceFree && !doorWaits && (heldFirstPlace === null || heldFirstPlace === 'door'));
  /* ═══ IT STAYS UNTIL IT IS SAVED OR PUT AWAY (2026-12-29) ═══ It was taken
     out of storage as it was drawn: a reload or a second share before a press,
     and it was gone. What waits is on the device, under this person
     (`lib/shares-waiting`), and is offered one at a time, the first first. */
  const [shares, setShares] = useState<readonly WaitingShare[]>([]);
  const ownAccount = storageScope?.accountId, ownProfile = storageScope?.profileId, ownName = auth?.profile?.name;
  useEffect(() => {
    if (!ownAccount || !ownProfile) { setShares([]); return; }
    const own = { accountId: ownAccount, profileId: ownProfile };
    setShares(takeSharesIn(own, Boolean(window.opener)));
    /* Answered in another tab: it is not asked here too. Nothing is added to a home being looked at. */
    const elsewhere = (event: StorageEvent) => { if (!event.key?.endsWith(':sharedIn')) return; const still = new Set(sharesWaiting(own).map(one => one.id)); setShares(now => now.filter(one => still.has(one.id) || Boolean(one.missed && !one.text && !one.pictures))); };
    window.addEventListener('storage', elsewhere);
    return () => window.removeEventListener('storage', elsewhere);
  }, [ownAccount, ownProfile]);
  const nextShare = shares[0] ?? null;
  useEffect(() => {
    if (!nextShare) { setOfferedShare(null); return; }
    /* ONLY ON YOUR OWN WALL. An agent's wall has no save doors, and a note
       begun there would be kept against the agent; so the share waits until
       you are back on your own. */
    if (phase !== 'ready' || !composerDraft.ready || !ownProfile || standingAsAgent || memoryScope?.profileId !== ownProfile) return;
    const { text, url } = sharedText(nextShare);
    const found = readBrought(nextShare.text, ownName), several = found.kind === 'many' && found.chat ? found : null;
    /* A chat's first line is its date or its name: the newest thing said in it is what they would know it by. */
    const words = (several?.notes.at(-1)?.text ?? text).split('\n')[0]!.trim();
    /* THE PAGE COMES ALONG, AND SAYS SO (audit, 2026-12-06): "Just save it"
       keeps the address too, so under the quoted words the bubble names the
       site it is from, unless the quote already is the address. */
    const offer = { share: nextShare, text, site: url && words !== url ? linkSite(url) : null, preview: words.length > 120 ? `${words.slice(0, 119)}…` : words,
      fromBookmarklet: nextShare.via === 'bookmarklet' && Boolean(window.opener), several };
    if (!nextShare.account) { setOfferedShare({ ...offer, pictures: [], trouble: null }); return; }
    let live = true;
    void readSharedOffer(nextShare, text, ownProfile).then(came => { if (live) setOfferedShare({ ...offer, ...came }); });
    return () => { live = false; };
  }, [phase, memoryScope?.profileId, composerDraft.ready, standingAsAgent, ownProfile, ownName, nextShare]);
  /** One that could not be written into the draft goes when the save it became lands. */
  const shareTaken = useRef<() => void>(() => undefined);
  /** Saved or put away: it goes from the page at once, and from the device when `after` has it safe. */
  const doneWithShare = useCallback((share: WaitingShare, after?: Promise<unknown>) => {
    setOfferedShare(null); setShares(now => now.filter(one => one.id !== share.id));
    if (!storageScope) return;
    const gone = () => shareIsDone(storageScope, share);
    if (after) { shareTaken.current = gone; void after.then(gone, reason => { if (draftProblem(reason) === 'worldDraftChangedElsewhere') gone(); }); }
    else shareIsDone(storageScope, share);
  }, [storageScope]);
  const freshNoteFromHomeRef = useRef<() => void>(() => undefined);
  /** "Add a note": only now does the share reach the notepad and its draft. */
  const takeOfferedShare = useCallback(() => {
    const offer = offeredShare;
    if (!offer || standingAsAgentRef.current || memoryScopeRef.current?.profileId !== storageScope?.profileId) return;
    /* A picture is a new thing to keep, as one chosen from the bar is: it
       starts on a blank page, and a draft under way waits in its own row. */
    if (offer.pictures.length) freshNoteFromHomeRef.current();
    const before = draftRef.current.trim();
    const next = before ? `${before}\n\n${offer.text}` : offer.text;
    draftRef.current = next; setDraft(next);
    if (offer.pictures.length) composerDraft.setMedia([...composerDraft.current.current.media, ...offer.pictures]);
    /* The draft is on the device before the share leaves it; a draft that could not be written leaves the share. */
    doneWithShare(offer.share, composerDraft.flush());
    closeAfterSave.current = offer.fromBookmarklet;
    /* and in the notepad the creature's ask carries on — a note, or That's all */
    setShareArrived(true);
    startNewInspiration();
  }, [offeredShare, setDraft, startNewInspiration, storageScope?.profileId, composerDraft, doneWithShare]);

  const [shareArrived, setShareArrived] = useState(false);
  /* AN AI CHAT PASTED INTO THIS NOTE: its save records the door ('chat'),
     forgotten as the share mark is, when the note is kept or folded away. */
  const [chatPasted, setChatPasted] = useState(false);
  useEffect(() => { if (!mouthOpen) setChatPasted(false); }, [mouthOpen]);
  /* THE "<" ASKS BEFORE IT LEAVES A NOTE WITH SOMETHING IN IT (founder,
     2026-11-09): Keep as draft or Discard, in the creature's bubble on the
     notepad (`LeaveAsk` in `InspirationComposer`). An empty note just leaves. */
  /* Preload the One-by-one reader chunk whenever the user belongs to a cohort. */
  const [noteInCohort, setNoteInCohort] = useState(false);
  const [noteCohortId, setNoteCohortId] = useState<string | null>(null);
  /* THE TALK WHOSE PAGE A PHOTO OR A VOICE NOTE WAS TAKEN FROM (January 10 walked,
     2026-12-30): it stands on that page afterwards, as a typed line does. */
  const [noteMomentId, setNoteMomentId] = useState<string | null>(null);
  const activeCohortSeat = useMemo(() => {
    if (!cohort.seats.length) return null;
    if (noteCohortId) {
      const picked = cohort.seats.find((s) => s.id === noteCohortId);
      if (picked) return picked;
    }
    const now = Date.now();
    return cohort.seats.find((s) => momentAt(s.moments, now) !== null) ?? cohort.seats[0]!;
  }, [cohort.seats, noteCohortId]);
  useEffect(() => { if (!mouthOpen) { setNoteInCohort(false); setNoteCohortId(null); setNoteMomentId(null); } }, [mouthOpen]);
  const [leaveAsking, setLeaveAsking] = useState(false);
  const leaveAskingRef = useRef(leaveAsking); leaveAskingRef.current = leaveAsking;
  useEffect(() => { if (!mouthOpen) setLeaveAsking(false); }, [mouthOpen]);
  /* Forgotten by the two ways a note ends — kept, or folded away as a
     draft — and not by the notepad merely being closed, which it also is
     while it is on its way open (and may blink through while the page's
     own address settles). */
  /** The way out that keeps the words: the page folds, the draft stays. */
  const saveAsDraft = useCallback((then: () => void = () => viewNavigationRef.current.closeToHome()) => {
    if (preparingInspirationRef.current) {
      composerEpoch.current += 1; uploadController.current?.abort(); preparingInspirationRef.current = false;
      setPreparingInspiration(false); setUploadingMediaId(null);
    }
    setShareArrived(false); shareTaken.current = () => undefined;
    void recording.stop().then(() => { setMouthOpen(false); setMouthNote(''); then(); });
  }, [recording.stop]);

  const closePage = () => {
    if (viewNavigationRef.current.view?.compose) { saveAsDraft(); return; }
    commitOpenNote();
    viewNavigationRef.current.closeToHome();
  };

  /** The bare sky's "<" (`/?view=sky`, an old address): to the Principles page. */
  const backToPrinciples = () => viewNavigationRef.current.write({ ...EMPTY_VIEW, wallId: viewNavigationRef.current.view?.wallId ?? null, open: 'principles' });
  /* A PAGE WHOSE OWNER IS NOT KNOWN YET stands in with its own "<"; Escape
     is that "<" too (nav system R3; back audit, 2026-11-12). */
  const standingIn = (listing || making === 'talk' || principlesOpen) && !storageScope;
  const standInRef = useRef({ standingIn, closePage }); standInRef.current = { standingIn, closePage };

  /**
   * THE ONE "<" HANDLER FOR EVERY PAGE (nav system R3). The header's "<",
   * Escape (each page's `DialogSurface.onClose`), Android back and the iOS
   * edge swipe all call this, so they can never disagree about where a page
   * goes: a saved note to the list or the sheet it came from, a chat to Past
   * chats when it came from there, a list to the chat it came from, and
   * everything else home.
   */
  const backPageRef = useRef<() => void>(() => undefined);
  /* An open save goes back onto the card it was opened from (`lib/carry`). */
  const backPage = () => {
    const note = viewNavigationRef.current.view?.note;
    if (note && closeSavedNote.current) carryFromSave(note, stepBack); else stepBack();
  };
  const stepBack = () => {
    const close = closeSavedNote.current;
    if (close) { close(); return; }
    if (making === 'inspiration') {
      /* A second press on "<" while it asks is "no, I'm staying". */
      if (leaveAsking) { setLeaveAsking(false); return; }
      const live = composerDraft.current.current;
      const something = Boolean(live.text.trim() || live.media.length || live.linkText?.trim() || live.recordingCandidate)
        || recording.phase !== 'idle' || dictation.listening;
      if (something && mouthOpen) { setLeaveAsking(true); return; }
      saveAsDraft(); return;
    }
    /* EVERY OTHER "<" GOES HOME: a chat, Past chats, Inspirations (founder,
       2026-11-12: "regardless how many times you do that the back button
       should always go back to home"), except a sentence pressed on Principles, who
       answers when that was gone to from an open inspiration, and a
       principle pressed on the one it conflicts with. */
    if (viewNavigationRef.current.closeLineBack()) return;
    /* And a session opened from the program's page, or a talk's, which it goes back to. */
    if (viewNavigationRef.current.view?.list) { viewNavigationRef.current.closeOpen(); return; }
    closePage();
  };
  backPageRef.current = backPage;

  /**
   * KEEP IT. The owned draft and immutable pending intent survive until a
   * saved row is confirmed. Only then does its orb arrive; a late completion
   * never clears newer words or appends an already-known memory twice.
   */
  /**
   * The product's one translation of an error into words, kept in `lib` so the
   * boot's failure screen uses the SAME one — see `why-failed.ts` for the
   * divergence that put it there.
   */
  const whyFailed = useCallback(
    (err: unknown, fallback: string): string => sayWhyFailed(err, fallback, localeRef.current),
    [],
  );

  const sourceListMutationRef = useRef(0);
  const refreshPersonalArchive = useCallback(() => {
    if (!readingMountedRef.current || offlineRef.current) return;
    sourceListMutationRef.current += 1;
    retryFieldRef.current?.('refresh');
  }, []);
  const attachmentRequestsRef = useRef(new Set<string>());
  const birthInspiration = (id: string, text: string, atMs: number, serverId?: string, greeted = false, /** All they wrote, where `text` is its beginning. */ own = text) => {
    const seed: BornSeed = { id, ...(serverId ? { sigId: serverId } : {}), capturedMs: atMs, updatedMs: atMs,
      textPreview: text, kind: "note", quote: null, reflectionCount: 0,
      cited: false, roots: 0, promotion: 0, onPoster: false, underPrinciple: false, terms: [] };
    bornRef.current = [...bornRef.current, seed]; simApiRef.current?.born(seed, greeted || isHard(own));
    if (serverId) bornIdsRef.current.add(serverId);
    setClockMs(atMs);
  };
  const settleSubmittedInspiration = async (intent: { accountId: string; profileId: string; draft?: { id: string; revision: number }; text: string; keys: string[] }, inspirationId: string, assertCurrent: () => void) => {
    assertCurrent();
    const ownsDraft = () => intent.profileId === memoryScopeRef.current?.profileId && intent.accountId === memoryScopeRef.current?.accountId;
    if (!ownsDraft()) throw new Error('Save owner changed');
    const currentDraft = composerDraft.current.current;
    const settledCurrentDraft = await composerDraft.settle(intent.draft, inspirationId, assertCurrent, intent.keys);
    assertCurrent();
    if (!ownsDraft()) throw new Error('Save owner changed');
    const latestDraft = composerDraft.current.current;
    const preserveNewer = intent.draft ? !settledCurrentDraft
      : latestDraft.id !== currentDraft.id || latestDraft.revision !== currentDraft.revision || latestDraft.media.length > 0;
    const remaining = preserveNewer ? latestDraft.text : settleInspirationDraft(profileStorageKey(memoryScope, 'draft'), intent.text, draftRef.current);
    draftRef.current = remaining; setDraft(remaining);
    return {remaining,preserveNewer};
  };
  const submittedOf = (intent: AuthoredSaveIntent) => ({ accountId: intent.accountId, profileId: intent.profileId, draft: intent.draft, text: intent.input.text,
    keys: intent.input.attachments?.flatMap(item => item.type === 'link' ? [] : [item.key]) ?? [] });
  inspirationSaveHandlers.current = {
    onResolved: async (intent, result, initiated, assertCurrent) => {
      if (intent.operation !== 'inspiration' || intent.profileId !== memoryScopeRef.current?.profileId) return;
      const since = initiated && saveSince.current || sinceNow();
      const {remaining,preserveNewer} = await settleSubmittedInspiration(submittedOf(intent), result.inspiration.id, assertCurrent);
      setMouthNote('');
      const made = result.inspiration, detail = toInspirationDetail(made);
      const displayText = detail.preview;
      if (intent.profileId === storageScope?.profileId) {
        const known = inspirationsRef.current?.some((item) => item.id === made.id) || bornIdsRef.current.has(made.id);
        const revision = ++sourceListMutationRef.current;
        detailsRef.current.set(made.id, detail);
        if (!known && !result.recovered) birthInspiration(made.id, displayText, Date.parse(made.createdAt), made.id, initiated && !remaining && !preserveNewer, made.text);
        setInspirations((previous) => {
          if (previous?.some((item) => item.id === made.id)) return previous.map((item) => item.id === made.id ? detail : item);
          return !result.recovered ? [...(previous ?? []), detail] : previous;
        });
        // A resumed older save may be outside the initially loaded field. Read
        // its actual total rather than incrementing an already-counted memory.
        if (!known && result.recovered) void loadInspirations(intent.profileId).then((field) => {
          if (!readingMountedRef.current || sourceListMutationRef.current !== revision) return;
          setInspirations(field.inspirations); setFieldBeyond(beyondOf(field));
        }).catch(() => undefined);
      }
      /* IN THE COHORT TOO, when this save's own press chose it. The choice was
         written against its draft at that press, so a save resent later, or
         found after a reload, still goes, and no other save picks it up. */
      if (storageScope && intent.profileId === storageScope.profileId) void placeChosenSave(storageScope, intent.draft, made.id).catch(() => undefined);
      if (result.processing) sourceProcessing.track(made.id, result.processing);
      // Legacy text-only intents may still be in the journal. New bundle
      // intents have already committed all requested attachment rows.
      const links = Array.from(new Set(made.text.match(/https?:\/\/[^\s<>"')]+/g) ?? []));
      for (const url of intent.input.attachments ? [] : links) {
        const linkKey = `${made.id}:${url}`;
        if (made.attachments.some((item) => item.url === url) || attachmentRequestsRef.current.has(linkKey)) continue;
        attachmentRequestsRef.current.add(linkKey);
        void finalizeAttachment({ type: 'link', inspirationId: made.id, url }).catch(() => { attachmentRequestsRef.current.delete(linkKey); });
      }
      /* `shouldReflect` IS GONE (2026-10-10), and it had never once been
         true. It read `intent.reflect`, which came from `keepIt(andReflect)`,
         which came from `InspirationComposer`'s `onSubmit` — and the composer
         has only ever called `onSubmit(false)`. So the branch it guarded
         (opening a question sheet on the thing just saved) was unreachable
         code behind a flag nothing could set. It went with the fold rather
         than because of it; see the tombstone on the sheet itself. */
      return () => { if (!remaining && !preserveNewer && !composerDraft.current.current.media.length) {
        setMouthOpen(false);
        if (initiated) {
          const sim = simApiRef.current;
          /* WORDS OF PAIN OR DANGER ARE NOT TAKEN (2026-12-31; it held them on a small paper, and "나 진짜 죽고 싶어" stood
             in its hands over the way to somebody): no paper, no jump, no light, no swallow. It is simply there. */
          let hard = isHard(made.text) || helpIn(made.text) !== null;
          const says = () => { if (!hard) sim?.acknowledge('kept'); };
          if (hard) { /* it is there */ }
          else if (!wakaHands.current) says();
          else { const ends = wakaHands.current.giveToWaka(document.querySelector('.jar-inspiration-composer'), { at: () => sim?.creatureAt({ resting: true }) ?? null, take: (thing, way) => sim?.take(thing, way) },
            document.querySelector<HTMLElement>('.jar'), says);
            giving.current = () => { hard = true; ends(); }; }
        }
        /* "I'M INSPIRED!", SAID BY THE ONE WHO JUST JUMPED. Founder,
           2026-10-16: "saved and lets chat about it should come from the
           agent's speech bubble. as soon as user saves inspiration, i love
           how the character jumps up and down, but for a few sec, make that
           say 'I'm inspired!' and the CTA should be let's chat about it." The
           bubble's act is the chat about THIS save (see the bubble below). */
        /* ═══ "KEPT", SAID BY THE ONE WHO JUST JUMPED (design E4) ═════════
           The bubble answers the save with "Kept" and two acts — Talk about
           it, See all.
           A SAVE IS ALWAYS ANSWERED HERE (rehearsal, 2026-12-28). It was not
           while a pattern still forming stood asked: the bar said "Saved" and
           the thought about the save was never said, so from the first
           pattern on, every save was met with one word. The question is not
           lost: it is the first dot, as an early guess is. */
        /* ONE THAT WENT BY ITSELF WAITS ITS TURN (2026-12-30): sent again when the page was loaded, or the network was
           back, it said "Saved" over what they were reading. It is one more dot behind, as what waited in the outbox is. */
        const wentOn = initiated && !since.here();
        if ((wentOn || !initiated && !mouthOpen) && memoryScope && somethingIsRead.current()) {
          /* And so does one they saved and pressed on from before it was in: the bar says that it is. */
          if (wentOn) { closeAfterSave.current = false; saysOverBar(['worldBubbleKept']); setShareArrived(false); shareTaken.current(); shareTaken.current = () => undefined; viewNavigationRef.current.closeComposer(); }
          keptRef.current.join({ owner: `${memoryScope.accountId}:${memoryScope.profileId}`, id: made.id, text: displayText, own: made.text, attachments: detail.attachments, came: true });
          return;
        }
        /* Each save is its own "Kept", even when the words are the same. */
        setKeptSaves(n => n + 1);
        /* NOT OVER A SITTING (2026-12-27): a pick saved from its card is
           answered by the card leaving, and the next one is asked. */
        if (!reviewingRef.current) since.say(atWallRef.current.kind === 'self' ? say('worldBubbleKept') : formatMessage(locale, 'worldSavedToProfile', { name: atWallRef.current.name }), !somethingIsRead.current());
        feel('success');
        if (initiated) { setShareArrived(false); shareTaken.current(); shareTaken.current = () => undefined; }
        if (initiated && closeAfterSave.current) { closeAfterSave.current = false; /* The way to somebody stands in this window. */ if (!helpIn(made.text)) window.setTimeout(() => window.close(), 1700); }
        if(initiated)savedHere.current();
        if(initiated)savesAnswered.current=new Set([made.id]);
        if(initiated&&memoryScope)keptRef.current.put({owner:`${memoryScope.accountId}:${memoryScope.profileId}`,id:made.id,text:displayText,own:made.text,attachments:detail.attachments});
        viewNavigationRef.current.closeComposer();
      } };
    },
    onRemoved: async (intent, assertCurrent) => {
      if (intent.operation !== 'inspiration') return;
      await settleSubmittedInspiration(submittedOf(intent), intent.acknowledged?.inspirationId ?? 'removed', assertCurrent);
    },
    onEditRejected: (intent) => {
      if (intent.operation !== 'inspiration') return;
      const draft = restoreInspirationDraft(profileStorageKey(memoryScope, 'draft'), intent.input.text, draftRef.current);
      draftRef.current = draft; setDraft(draft); setMouthOpen(true); setCharSay('');
    },
  };

  // The immutable, owned intent is durable before anything is sent. A newer
  // draft can be written meanwhile, but cannot replace an unresolved save.
  /* A PHONE THAT CANNOT KEEP THE DRAFT CAN STILL SEND IT (2026-12-29): full, or
     refusing storage, it could save nothing while the server was right there.
     Only a draft changed in another tab stops the press: that one asks. */
  const keepDraft = async () => {
    try { await composerDraft.flush(); }
    catch (reason) { if (draftProblem(reason) === 'worldDraftChangedElsewhere') throw reason; }
  };
  const uploadDraftFiles = async (media: InspirationDraftMedia[], controller: AbortController, current: () => void, submitted?: { id: string; revision: number }) => {
    if (!memoryScope) throw new DraftProblem('worldComposerUploadFailed');
    return uploadInspirationMedia({ media, profileId: memoryScope.profileId, signal: controller.signal,
      assertCurrent: current, uploading: setUploadingMediaId,
      persist: async (id, update) => {
        current();
        const before = composerDraft.current.current;
        composerDraft.setMedia(before.media.map(row => row.id === id ? { ...row, ...update } : row));
        // Receipt storage is part of this submission. A human edit breaks
        // this revision chain and must survive the older save's settlement.
        if (submitted?.id === before.id && submitted.revision === before.revision) submitted.revision = composerDraft.current.current.revision;
        await keepDraft(); current();
      },
    });
  };
  const retryDraftFile = async (id: string) => {
    if (preparingInspirationRef.current || inspirationSave.pending || inspirationSave.busy || checkingFilesCount.current || recording.phase !== 'idle') return;
    const item = composerDraft.current.current.media.find(row => row.id === id);
    if (!item?.blob || item.uploaded) return;
    preparingInspirationRef.current = true; setPreparingInspiration(true); setMouthNote('');
    const epoch = ++composerEpoch.current, controller = new AbortController(); uploadController.current = controller;
    const current = () => { if (controller.signal.aborted || composerEpoch.current !== epoch) throw new Error('Save owner changed'); };
    try { await keepDraft(); current(); await uploadDraftFiles([item], controller, current); }
    /* Said through the same catalogue as a keep: a draft that changed in
       another tab is that conflict (and offers a separate draft), not "the
       upload failed". */
    catch (reason) { if (composerEpoch.current === epoch) sayMouthProblem(draftProblem(reason, 'worldComposerUploadFailed')); }
    finally { if (composerEpoch.current === epoch) { preparingInspirationRef.current = false; setPreparingInspiration(false); setUploadingMediaId(null); } }
  };
  /* ═══ WHETHER SAVE CAN BE PRESSED, AND WHAT THE BAR IS SAYING ═════════
     Both read by the dock. They sit here, directly above `keepIt`, because
     the first is that function's own guard said once instead of twice —
     `whyNoSend` in `ConversationPanel` is the same shape for the same
     reason, and it was written after a Send that looked pressable and did
     nothing on press. The failure a disabled state prevents is a control
     that absorbs a press silently; the failure TWO copies of the condition
     cause is the same thing wearing a different hat. */
  /* ═══ SPEAKING INTO THE NOTE ══════════════════════════════════════════
     Founder: "is it not possible to do speech to text easily, or is audio
     the only easy way to record?"

     It is, and `lib/use-dictation.ts` carries the full argument for why it
     is the better default here rather than an extra: signals are derived
     from the WORDS of an inspiration, so a spoken thought that lands as
     text feeds the top of mind and is searchable, while the same thought as
     a `.webm` is opaque to every layer above storage.

     THE ANCHOR IS A REF, NOT THE RENDERED VALUE. The hook asks for the
     note's current words at the moment the microphone opens; reading
     `draft` from this closure would hand it whatever was on screen when
     this callback was last built. `draftRef` is the same seam every other
     handler in this file reaches through. */
  const dictation = useDictation(
    () => draftRef.current,
    (text) => {
      draftRef.current = text; setMouthNote('');
      /* The last words can land once the note is open again: the caret stays where they put it. */
      const field = document.activeElement === mouthFieldRef.current ? mouthFieldRef.current : null, from = field?.selectionStart ?? 0, to = field?.selectionEnd ?? 0;
      if (!field || from === field.value.length) { setDraft(text); return; }
      flushSync(() => setDraft(text)); field.setSelectionRange(from, to);
    },
    locale,
  );

  /* ═══ AND EVERY WAY OUT OF THE NOTEPAD RELEASES THE MICROPHONE ════════
     `dictation.stop()` had exactly ONE call site — the Stop control in the
     bar — so every other exit left the engine running. The page folds, the
     Stop control folds with it, and the only remaining release was `Home`
     unmounting: a tab left open on the world is a tab still transcribing
     into a draft nobody is looking at, on the one feature in this product
     whose own disclosure says the audio leaves the device.

     `saveAsDraft` STOPS THE RECORDER AND NOT THIS, which is how the hole
     stayed invisible. The two are the same kind of thing and only one of
     them was wired, so the notepad looked like it cleaned up after itself.

     SO IT IS THE SAME SHAPE THE RECORDER ALREADY HAS — see `if (!mouthOpen
     && recording.phase !== 'idle') void recording.stop()` further up, which
     was written for the same bug and is the precedent rather than a
     coincidence. A release at each exit was the alternative and is the
     five-call-sites rule again: `saveAsDraft`, the dock's Now row, a press
     on another place, a conversation, the browser's Back, and whatever
     opens the notepad's successor. The notepad being closed is the FACT; an
     effect on that fact cannot be forgotten by the next exit added.

     `stop` AND NOT `abort`: a person leaving mid-sentence still owns the
     words they had said, and `stop` asks the engine for its last final
     result, which lands in the draft they are leaving behind. `abort` is
     for unmount, where there is nothing left to write into. */
  useEffect(() => {
    if (!mouthOpen && dictation.active) dictation.stop();
  }, [mouthOpen, dictation.active, dictation.stop]);

  /* ═══ SAY IT: THE NOTEPAD, ALREADY LISTENING (design E1) ═══════════════
     The bar's Say it opens the notepad and starts the microphone as soon as
     that notepad is open — never over the world, so the release above never
     sees a microphone on with no page to write into. TAP to start,
     TAP Done to stop — never held: holding is unusable while walking or
     retelling a conversation. Where the browser cannot transcribe, the
     recorder takes the same press. */
  /* THE MICROPHONE STARTS INSIDE THE TAP, OR NOT AT ALL (code review,
     2026-11-08). WebKit lets speech recognition and getUserMedia start only
     inside a person's gesture, and its window is short.
     - The world is already at now (the common case): the notepad opens and
       the microphone starts right here, synchronously in the tap — both
       state changes commit together, so the release above sees the notepad
       open, never a microphone on over the world.
     - The world must wind back first (the dial in the past, the camera on
       the ground or in the sky): the notepad opens through the same wait
       Write uses (`startNewInspiration`), and the microphone is NOT started
       later, outside the gesture, where Safari would refuse it. It stands in
       the note bar ready to tap. */
  /* A FRESH NOTE FROM HOME'S VOICE AND SCREENSHOT (founder, 2026-11-09:
     "the photo is here when im trying to record fresh"). Each is a new thing
     to keep, so it starts on a blank page; the draft it would have reopened is
     set aside in its own row and comes back to Keep a thought once this one
     is done (`startFresh` / `resumeLatest` in `use-inspiration-draft`). Only
     from home: with the notepad already open, the press belongs to that note. */
  /* A FRESH NOTE UNDER WAY IS NEVER RESUMED OVER (code review, 2026-11-09):
     the notepad opens a commit after the press, and in that gap the empty
     fresh draft looked like "nothing on the page", so `resumeLatest` read the
     set-aside draft back and the screenshot landed in it. Set by the press,
     cleared when the notepad next closes, and asked again after the read. */
  const freshUnderway = useRef(false);
  const freshNoteFromHome = () => {
    if (mouthOpen) return;
    /* Set even when the page was already empty and nothing was set aside: a
       resume that started before the press may still be reading, and it
       must not land over this note either. */
    freshUnderway.current = true;
    if (composerDraft.startFresh()) draftRef.current = '';
  };
  freshNoteFromHomeRef.current = freshNoteFromHome;
  const screenshotIntoNewNote = (files: File[], fromMoment?: string) => {
    /* MORE THAN ONE NOTE HOLDS ARE EACH THEIR OWN SAVE (rehearsal, 2026-12-28).
       Ten screenshots of a day opened one note holding ten, and a note takes
       six: Save stood dead, and why was only in a title no phone shows. They
       come in as the first ones do, and as the week page has always split
       them (`week-outbox`). */
    if (files.length > KEEP_FILE_LIMIT && storageScope && !importAbort.current) { startImport(files, 'photos', sinceNow(), undefined, fromMoment); return; }
    freshNoteFromHome(); startNewInspiration(); if (fromMoment) setNoteMomentId(fromMoment); void addInspirationFiles(files);
  };
  /** What was dragged or pasted in: a picture goes through the picture
      button's door, anything else through the note's file button's door, so
      a PDF is taken or refused exactly as that button takes or refuses it
      (2026-12-27). */
  const addArrivedFiles = (files: File[]) => {
    const pictures = files.filter(file => file.type.startsWith('image/') || (!file.type && /\.(png|jpe?g|webp|gif|heic|heif|avif)$/i.test(file.name)));
    const others = files.filter(file => !pictures.includes(file));
    if (pictures.length) void addInspirationFiles(pictures);
    if (others.length) void addInspirationFiles(others, 'file');
  };

  /* ═══ BRING THEM IN ON DAY ONE (founder, 2026-11-27, flow A) ═══════════
     A new person (fewer than `FEW_SAVES`) is asked once, in the bubble, for
     what they already saved elsewhere: Photos, Files, Not now. Any answer is
     remembered per profile; after it the bar's photo button is the door.
     Each picked item becomes its own save (`bringInImports`), and as each
     lands a light rises from the bar into the creature and the save is born
     on the field, which is what grows its glow (`born` flares it, and the
     aura's reach is `savingLight` over your saves). Then the usual reading:
     the hunch poll above already asks again when the count grows.
     STATES RENDER, NUMERALS NEVER: the bubble says "Bringing them in…" and
     then "Reading them now…", never how many. */
  const [importAnsweredHere, setImportAnsweredHere] = useState(() => importAnswered(storageScope));
  /* WHAT DID NOT COME IN, said above the bar rather than in the bubble, so a
     hunch or a reading landing in the bubble does not take it away (code
     review, 2026-11-27). It stands for `IMPORT_NOTICE_MS`, or until pressed. */
  const [importNotice, setImportNotice] = useState<MessageKey[] | null>(null);
  /* Whether the last pick brought anything in. The bubble's own run ends the
     moment a reading stands there; the page in Settings still has to say so. */
  const [importLanded, setImportLanded] = useState(false);
  const [importLights, setImportLights] = useState<Array<{ id: string; x: number }>>([]);
  /* THE SAME THREE LIGHTS, WHERE A LINE STANDS (rehearsal for January 10,
     2026-12-30). The bubble says that pictures are coming in only when nothing
     else stands in it, and by the second save WAKA's thought about the first
     always does: ten pictures chosen were answered by nothing at all, for as
     long as they took. The line stays, and the bar says it instead. */
  const importInBubble = readingPlaceFree && !lead && !hunch && !standingAsAgent;
  const importTimers = useRef<number[]>([]);
  const importAbort = useRef<AbortController | null>(null);
  const importRunRef = useRef(importRun); importRunRef.current = importRun;
  const leadRef = useRef(lead); leadRef.current = lead;
  /* THE PICKERS LIVE HERE, NOT IN THE BUBBLE (code review, 2026-11-27). The
     system picker can stay open for a long time, and the bubble's ask may go
     while it is open (a hunch lands, the connection drops); an input that
     unmounted with it would drop the pick on the floor. Here, a pick always
     lands. */
  const importPhotosRef = useRef<HTMLInputElement>(null);
  const importFilesRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { importAbort.current?.abort(); importTimers.current.forEach(id => window.clearTimeout(id)); }, []);
  /* NOR WHILE A SAVE WAITS OR ARRIVES: both asks need the network, and "save just one"
     under a save just made says it was not heard. */
  const saveUnderway = outbox.waiting || importLights.length > 0;
  /* THEIR LINE OF THE DAY BEFORE, with nothing better written (`line-from-before`).
     A press of WAKA goes on to what home asks. */
  const lineBack = before.line && !refusedWords.includes(feltSave(before.line.id)) && !stillDays && (heldFirstPlace === null || heldFirstPlace === 'line') && (heldFirstPlace === 'line' || linesFirst || !hunch && !claimQueue.some(claim => claim.status === 'emerging')) && !saveUnderway && !importRun && hunchAsked ? before.line : null;
  lineTurned.current = () => { if (readsOf && atWall.kind === 'self') turnedLine(readsOf); };
  passLineRef.current = calmNow && hereAlone ? () => { calmPassed.current = savesMade.current; passCalm(storageScope); setCalmPassed(times => times + 1); } : lineBack ? before.pass : null;
  const lineBackShown = lineBack && readingPlaceFree && atNowView ? lineBack.id : null;
  const wasSaid = useRef(before.wasSaid); wasSaid.current = before.wasSaid;
  useEffect(() => lineBackShown ? whenInFront(SAID_MS, () => wasSaid.current()) : undefined, [lineBackShown]);
  /* And it is not first on more than three days either (2026-12-30): left unanswered it stood for good. */
  const importWaits = importSetAside || askHadItsDays('import-ask') || saveUnderway || lineBack || stillDays || restsNow || oneAsk !== null && !isOffer || !mayAskForMore && heldFirstPlace !== 'import' || heldFirstPlace !== null && heldFirstPlace !== 'import' ? false : !importAnsweredHere && !importRun && phase === 'ready' && atWall.kind === 'self' && !standingAsAgent &&
    !offline && Boolean(storageScope) && savedCount !== null && savedCount < FEW_SAVES &&
    /* A READING OR A HUNCH IS ALREADY WHAT THE BUBBLE IS FOR: the ask waits
       behind them, since the reading is the product and the ask only hurries
       it. With saves to guess from, it also waits for the first ask for a
       hunch to answer, so it never stands for a moment and is then replaced. */
    /* NOT BEFORE THE FIRST SAVE (2026-12-27, "onboarding도 더 공감되고 이쁘고
       좋게 만들 수 있으면 고쳐봐"; the same day, "now two things to read").
       A person who had saved nothing met this ask first and the ask for a
       first save only after answering it: two things to read before one
       save. With nothing saved the creature says ONE sentence, which names
       what a first-year already has (a screenshot, something someone said),
       and the bar's photo button is lit as this ask's Photos door. Bringing
       in is asked once there is a save of theirs. REPLACES "a new person is
       asked on landing" (2026-11-27, flow A) for a home with nothing saved. */
    !lead && !hunch && savedCount > 0 && hunchAsked &&
    /* NOR OVER A QUESTION ALREADY ASKED: a pattern still forming is asked in
       the bubble ("Yes" / "Not really"), and it is never hidden (final review,
       2026-11-27). One that comes while this is read waits for a press. */
    (heldFirstPlace === 'import' || !claimQueue.some(claim => claim.status === 'emerging'));
  /* An offer they are reading is not taken from under them. */
  const askToImport = importWaits && !isOffer;
  askToImportRef.current = askToImport;
  useStood(storageScope?.profileId ?? null, inFront && askToImport && readingPlaceFree ? 'import-ask' : null);
  /* EVERYTHING IT HAD TO SAY HAS HAD ITS DAYS (2026-12-30): that is said, with one easy thing beside it, and never
     that it is "looking at how these connect", which was so on the first day only. Nor of a single save: that one is held, and "잘 가지고 있을게요" stands. Nor while what they saved is something WAKA leaves alone. Nor while WAKA rests, which is what it says then. */
  const restsQuiet = !stillDays && !restsNow && (mayAskForMore || heldFirstPlace === 'said') && !standingAsAgent && atWall.kind === 'self' && !offline && !lead && !hunch && hunchAsked && !saveUnderway && savedCount !== null && savedCount > 1
    && (heardHunch !== null || openingDay(inspirations?.[0]?.capturedMs ?? Date.now()) < openingDay());
  noneSavedRef.current = savedCount === 0 && !canOfferReview;
  /* ═══ NOTHING SAVED YET: THE CREATURE ASKS, GLASSES ON ═══ (founder,
     2026-12-15). Onboarding no longer asks its three questions; home asks
     the one that matters, in the creature's own bubble, wearing the reading
     glasses the onboarding question wore. The bar is where it is answered
     (`data-invites="save"` lights it). Glasses otherwise stay the review's
     alone (2026-11-09). */
  const asksForFirst = !saveUnderway && !firstOnItsWay && !stillDays && !standingAsAgent && atWall.kind === 'self' && phase === 'ready' && savedCount === 0 &&
    !askToImport && !importRun && !lead && !hunch && !canOfferReview && companionPrompt === 'reading';
  /* Before it asks for one of theirs it offers one of its own, once (`SecretAsk`), without glasses. */
  const secret = useSecret(storageScope, { asks: asksForFirst, writing: mouthOpen, offline });
  useEffect(() => {
    if (asking || askingBroadcast) return;
    simApiRef.current?.think(asksForFirst && !mouthOpen && !secret.stands);
  }, [asksForFirst, mouthOpen, secret.stands, asking, askingBroadcast]);
  /* THE SAME LANDING A SAVE FROM THE NOTEPAD GETS (`onResolved` above):
     known to the details, born on the field, counted, its processing tracked. */
  const landImported = (made: ApiInspiration) => {
    if (made.profileId !== storageScope?.profileId) return;
    const detail = toInspirationDetail(made);
    sourceListMutationRef.current += 1;
    detailsRef.current.set(made.id, detail);
    const known = inspirationsRef.current?.some(item => item.id === made.id) || bornIdsRef.current.has(made.id);
    if (!known) birthInspiration(made.id, detail.preview, Date.parse(made.createdAt), made.id, false, made.text);
    setInspirations(previous => previous?.some(item => item.id === made.id) ? previous : [...(previous ?? []), detail]);
    if (made.processing) sourceProcessing.track(made.id, made.processing);
  };
  /* THE LIGHT EXPLAINS THE SAVE: it rises from the bar, where saving
     happens, into the creature, and the save is born as it arrives. With
     less motion asked for there is no flight, only the arrival. */
  const riseAndLand = (made: ApiInspiration, gone: () => boolean): Promise<void> => {
    if (prefersStillness()) { landImported(made); return Promise.resolve(); }
    setImportLights(lights => [...lights, { id: made.id, x: Math.round((Math.random() - 0.5) * 160) }]);
    return new Promise(done => {
      importTimers.current.push(window.setTimeout(() => {
        if (gone()) return done();
        landImported(made); setImportLights(lights => lights.filter(item => item.id !== made.id)); done();
      }, IMPORT_FLIGHT_MS));
    });
  };
  /* ═══ WHAT WAITED ARRIVES (2026-12-28, `lib/week-outbox`) ═══ While saves
     wait, one still light stands over the bar (`HomeBar`'s notice), with the
     reason beside it unless the creature is saying it. As each lands, the same light a picture brought in
     has rises from there into the creature, which says at once what just
     happened: what was waiting is saved. When the last has landed it goes on
     about the newest as after any save, under the same words, or, while a line
     about another save stands or is awaited, as one more dot behind that. It speaks only
     where nobody is reading or writing something else. (Between the two it
     used to say it had nothing to say yet; founder, 2026-12-28: "좀 이상해".) */
  /* THE NETWORK IS BLAMED ONLY WHEN IT IS GONE (2026-12-28). A server in
     trouble was "waiting for the internet" too, to somebody whose internet was
     fine. Both lines stay true to what happens: it goes by itself either way
     (`WeekOutboxFlush`), and the words follow the network while they stand. */
  const networkGone = useNetworkGone();
  /* BACK ONLINE, WHAT IT SAYS STAYS WHILE THEY ARRIVE (2026-12-30): that is a second or two, and a
     sentence for it was gone before it was read. Longer than that, it says that it is sending. */
  const [backSince, setBackSince] = useState(false), wasGone = useRef(networkGone);
  if (wasGone.current !== networkGone) { wasGone.current = networkGone; setBackSince(!networkGone); }
  useEffect(() => { if (!backSince) return undefined; const timer = window.setTimeout(() => setBackSince(false), BACK_ONLINE_MS); return () => window.clearTimeout(timer); }, [backSince]);
  const stillGone = networkGone || backSince && !outbox.failed;
  const waitLine = say(importRun === 'bringing' ? 'worldImportBringing' : stillGone ? 'weekWaiting' : outbox.bringing || (!outbox.waiting && charSay === say('worldImportBringing')) ? 'worldImportBringing' : outbox.failed ? 'worldSendsItself' : 'worldChatSending');
  const saysWaiting = waitsSaid;
  const saysIn = charSay === say('worldSavedAfterWait');
  overLine.current = saysWaiting || saysIn || charSay === say('worldBubbleKept');
  const waitLineRef = useRef(() => waitLine); waitLineRef.current = () => say(networkGone ? 'weekWaiting' : outbox.failed ? 'worldSendsItself' : 'worldChatSending');
  useEffect(() => { if (saysWaiting) setCharSayNow(waitLine); }, [saysWaiting, waitLine]);
  useEffect(() => { if (pressedSave && !preparingInspiration && !inspirationSave.busy) setPressedSave(false); }, [pressedSave, preparingInspiration, inspirationSave.busy]);
  /* From the first frame, and back from any page while it has no answer: before anything is drawn. */
  const saysSave = saveHolds && !importRun && !charSay && !mouthOpen && atNowView && !reviewing && !refusedAlone && (owedSaved || !companionPrompt.startsWith('kept:'));
  useEffect(() => { if (stillDays || owedSaved && charSay === say('worldBubbleKept')) setOwedSaved(false); }, [stillDays, owedSaved, charSay, say]);
  useLayoutEffect(() => { if (saysSave) { setCharSayNow((kept.newest || unreadHere) && !pressedSave && !keepsPick && !outbox.waiting ? say('worldBubbleKept') : waitLineRef.current()); setOwedSaved(false); } }, [saysSave, kept.newest, unreadHere, pressedSave, keepsPick, outbox.waiting, say]);
  /* One they made just before home was opened is looked for as one made here is: for what is left of its minute. */
  useEffect(() => {
    if (!unreadHere || !keptOwner || memoryScope?.profileId !== storageScope?.profileId) return;
    const held = inspirations?.find(row => row.id === unreadHere.id);
    if (!held && phase !== 'ready') return;
    savesAnswered.current = new Set([unreadHere.id]); setOwedSaved(true);
    kept.put({ owner: keptOwner, id: unreadHere.id, text: held?.preview ?? '', own: held && !held.attachments?.length ? held.preview : '', attachments: held?.attachments ?? [], waited: Math.max(0, REACTION_WAIT_MS - (unreadHere.until - Date.now())), unheld: true });
    setKeptSaves(n => n + 1);
  }, [unreadHere, keptOwner, memoryScope?.profileId, storageScope?.profileId, inspirations, phase, kept.put]);
  const unreadMarked = useRef<string | null>(null);
  useEffect(() => {
    if (!storageScope || atWall.kind !== 'self' || offline || memoryScope?.profileId !== storageScope.profileId) return;
    /* Where the way to somebody stands it stays marked for its minute: loaded again, home looks at it once more, and has the way again. */
    if (unreadMarked.current && unreadMarked.current !== kept.unread && !kept.lines.some(row => row.id === unreadMarked.current && row.heard)) readUnread(storageScope, unreadMarked.current);
    unreadMarked.current = kept.unread; if (kept.unread) savedUnread(storageScope, kept.unread, kept.unreadAt ?? undefined);
  }, [kept.unread, kept.unreadAt, storageScope, atWall.kind, offline, memoryScope?.profileId]);
  /* A sitting goes on with what else was picked from their day; what WAKA thinks of earlier saves waits for this one. */
  useEffect(() => { if (reviewing && saveHolds && !harvestWhy && !harvestQueue.length) leaveReview(); }, [reviewing, saveHolds, harvestWhy, harvestQueue.length, leaveReview]);
  /** Said over the bar while a line of WAKA's stands in the bubble: read once, then gone by itself. */
  const saysOverBar = (said: MessageKey[]) => {
    setImportNotice(said);
    importTimers.current.push(window.setTimeout(() => setImportNotice(now => now === said ? null : now), IMPORT_ALL_IN_MS));
  };
  /** What came in out of the line since home last spoke of it. */
  const cameIn = useRef(new Set<string>());
  /** The one of those that says they need somebody: what is said of them all is said of it, with the way there. */
  const cameHelp = useRef<ApiInspiration | null>(null);
  const arrived = useRef<(news: OutboxNews) => void>(() => {});
  arrived.current = news => {
    if (news.scope.accountId !== storageScope?.accountId || news.scope.profileId !== storageScope.profileId) return;
    const quiet = !mouthOpen && !reviewing && (!charSay || overLine.current);
    /* MANY BROUGHT IN ARE ONE ACT (2026-12-29): the rest are there without a
       light or a word each, and the last rises and is spoken of for all. */
    if (news.kind === 'landed') { cameIn.current.add(news.made.id); if (!news.among && helpIn(news.made.text)) cameHelp.current = news.made; }
    if (news.kind === 'landed' && news.among) { if (news.among === 'behind') landImported(news.made); else void riseAndLand(news.made, () => !readingMountedRef.current); return; }
    if (news.kind === 'landed') { if (saysWaiting && weekOutboxWaiting(news.scope) <= 1) setCharSay(say('worldSavedAfterWait')); void riseAndLand(news.made, () => !readingMountedRef.current); return; }
    /* Of what they brought in and pressed on from: that it waits is not said over what they read by then. */
    if (news.kind === 'added') { if (quiet) (importSince.current ?? sinceNow()).say(storageScope && !networkGone && !weekOutboxWaiting(storageScope, true) ? say('worldImportBringing') : waitLine); return; }
    if (news.kind !== 'rested' || news.among === 'behind' || mouthOpen || reviewing) return;
    const since = sinceNow();
    importTimers.current.push(window.setTimeout(() => {
      const made = news.among ? news.newest : cameHelp.current ?? news.newest;
      const lineOf = (of: ApiInspiration) => { const detail = toInspirationDetail(of); return { owner: `${news.scope.accountId}:${news.scope.profileId}`, id: of.id, text: detail.preview, own: of.text, attachments: detail.attachments, ...(news.among ? {} : { came: true as const }) }; }, line = lineOf(made);
      /* Nobody pressed the line that stands away: this one is a dot behind it. Over the word that it waits, it is what came of it. */
      /* SAID ONCE, WHEN ALL OF IT IS IN (2026-12-30): where it was said to wait, else over the bar. */
      const more = Boolean(storageScope && weekOutboxWaiting(storageScope, !news.among));
      if (more || !since.here() || !saysWaiting && !saysIn && (kept.holds() || !quiet || !charSayRef.current && (lead || hunch || promptLines.length > 1))) { kept.join(line); if (!more) { cameIn.current.clear(); cameHelp.current = null; } if (!more) saysOverBar([news.among ? 'worldBubbleKept' : 'worldSavedAfterWait']); return; }
      savesAnswered.current = new Set([...cameIn.current, made.id]); cameIn.current.clear(); cameHelp.current = null;
      kept.put(line); if (made.id !== news.newest.id) kept.join(lineOf(news.newest)); setKeptSaves(n => n + 1); since.say(say('worldBubbleKept'));
    }, prefersStillness() ? 0 : IMPORT_FLIGHT_MS));
  };
  useEffect(() => watchOutbox(news => arrived.current(news)), []);
  /* Nothing waits any more and nothing landed to say (it was refused): the
     line goes. Not before a landing's light has had its flight. */
  useEffect(() => {
    if (!saysWaiting || outbox.waiting || importRun === 'bringing') return;
    const timer = window.setTimeout(() => setCharSayNow(now => now === waitLine ? '' : now), IMPORT_FLIGHT_MS + 300);
    return () => window.clearTimeout(timer);
  }, [saysWaiting, outbox.waiting, waitLine, importRun]);
  /** What was refused opens as a note of its own; a draft already begun is set aside, not lost. */
  const openRefused = async (requestId: string) => {
    if (!storageScope) return;
    try {
      freshNoteFromHome();
      const words = await reopenRefused(storageScope, requestId);
      if (!await composerDraft.resumeLatest() && words && !composerDraft.current.current.text.trim()) setDraft(words);
      draftRef.current = composerDraft.current.current.text;
      startNewInspiration();
    } catch { setMouthNote(say('worldDraftKeepFailed')); }
  };
  const openStuck = () => {
    if (refusedSave) { void openRefused(refusedSave); return; }
    if (!editToSee) return;
    const { id, profileId } = editToSee, nav = viewNavigationRef.current;
    nav.write({ ...EMPTY_VIEW, wallId: profileId === storageScope?.profileId ? null : profileId, open: 'saves', note: id });
  };
  /* ANSWERED ON NOT NOW, OR WHEN AN IMPORT ACTUALLY STARTS: opening the
     picker and closing it empty is not an answer, so the ask stays. */
  const answerImport = (answer: ImportDoor | 'not_now') => { rememberImportAnswer(storageScope, answer); setImportAnsweredHere(true); setStoodFirst(null); };
  /* WHERE A HEAP WAS LET GO (`layHeap`): it lies there, and WAKA takes each
     piece as it is saved, in place of the light that rises from the bar. */
  const heap = useRef<Heap | null>(null);
  const takenByWaka = (made: ApiInspiration, from: File, gone: () => boolean): Promise<void> => {
    const lying = heap.current;
    return lying ? new Promise(done => lying.take(from, () => { if (!gone()) landImported(made); done(); })) : riseAndLand(made, gone);
  };
  const heapAway = () => { heap.current?.clear(); heap.current = null; };
  useEffect(() => heapAway, []);
  const importSince = useRef<SincePress | null>(null);
  /** `since`: taken as they chose them, before any of it was read. */
  const startImport = (files: File[], door: ImportDoor, since: SincePress, letGo?: { x: number; y: number }, fromMoment?: string) => {
    if (!storageScope || importAbort.current) return;
    answerImport(door);
    const controller = new AbortController(); importAbort.current = controller;
    importSince.current = since;
    const sim = simApiRef.current;
    if (letGo && sim) heap.current = wakaHands.current?.layHeap(files, letGo, { at: () => sim.creatureAt({ resting: true }), take: (thing, way) => sim.take(thing, way) }) ?? null;
    setImportRun('bringing'); setImportNotice(null); setImportLanded(false);
    /* ANSWERED WHERE ANY SAVE IS (2026-12-30): ten pictures were met with three lights, and with no word
       that they were in. The words stand from the choosing to the last of them, or until a press. */
    if (!reviewingRef.current) since.say(say('worldImportBringing'));
    const flights: Promise<void>[] = [], first = noneSavedRef.current, guessedBefore = hunchRef.current?.id, brought = new Set<string>();
    let newest: ApiInspiration | null = null;
    void bringInImports({ files, door, profileId: storageScope.profileId, signal: controller.signal, fromMoment,
      /* A picture the network would not take waits as any save does. */
      onUnsent: async save => { await enqueueWeekSaves(storageScope, [save], null); outboxTryFailed(storageScope); }, onLanded: (made, from) => {
      newest = made; brought.add(made.id);
      flights.push(takenByWaka(made, from, () => controller.signal.aborted));
    } }).then(async ({ landed, leftOut, capacity }) => {
      await Promise.all(flights);
      heapAway();
      if (controller.signal.aborted) return;
      importAbort.current = null; importSince.current = null;
      /* NOTHING LANDED: no reading is coming from this, so the bubble goes
         straight back to what it says and does not claim to be reading. */
      const made = newest as ApiInspiration | null, stillSaid = since.here() && charSayRef.current === say('worldImportBringing'), waits = weekOutboxWaiting(storageScope) > 0;
      const reads = landed > 0 && !leadRef.current && !hunchRef.current && !(first && landed === 1 && !leftOut);
      setImportRun(reads ? 'reading' : null); setImportLanded(landed > 0);
      /* AND ASK FOR THE HUNCH THE WAY A SAVE DOES, with its retries, however
         the count's own watcher saw these land. */
      if (landed && !lead) pollHunch(newestHunch.current);
      const saysSaved = () => {
        if (!made || !memoryScope) return;
        const detail = toInspirationDetail(made);
        const line = { owner: `${memoryScope.accountId}:${memoryScope.profileId}`, id: made.id, text: detail.preview, own: made.text, attachments: detail.attachments };
        /* They pressed on while it was read: it is one more dot behind what they read. */
        const nothingIsRead = !somethingIsRead.current();
        if (!since.here() && !nothingIsRead) { kept.join(line); return; }
        savesAnswered.current = brought;
        kept.put(line); setKeptSaves(n => n + 1); since.say(say('worldBubbleKept'), nothingIsRead);
      };
      /* With nothing better by then, "Saved" is what stays. */
      if (reads) importTimers.current.push(window.setTimeout(() => { if (importRunRef.current !== 'reading') return; setImportRun(null); if (!charSayRef.current) saysSaved(); }, IMPORT_READING_MS));
      /* THE ONE PHOTO THEY START WITH IS ANSWERED AS ONE THEY WRITE IS
         (2026-12-28): the bubble says Saved, looks, and says WAKA's thought
         about it. Several at once still wait for the guess across them. */
      if (landed) savedHere.current();
      /* A guess that came of them while they came is what follows; that they are saved is the bar's to say. */
      const guessed = Boolean(hunchRef.current && hunchRef.current.id !== guessedBefore);
      if (stillSaid) { if (reads || guessed && landed) since.say(''); else if (waits) since.say(waitLineRef.current()); else if (landed) saysSaved(); else since.say(''); }
      if (leftOut) {
        /* SAID PLAINLY, WITH A DOOR THAT WORKS. Photos can go again through
           the bar's photo button; the bar has no file door, so files are only
           said not to have come in. An hourly budget that ran out is "try
           again later", whichever door. */
        const next: MessageKey | null = capacity ? 'worldImportTryLater' : door === 'photos' ? 'worldImportTryPhotoButton' : null;
        setImportNotice([landed ? 'worldImportFewLeftOut' : 'worldImportNoneCameIn', ...(next ? [next] : [])]);
        importTimers.current.push(window.setTimeout(() => setImportNotice(null), IMPORT_NOTICE_MS));
      } else if (landed && (!stillSaid || guessed) && !waits && !reads) saysOverBar([IMPORT_ALL_IN]);
    });
  };
  /* THE SAME DOORS, FROM SETTINGS, WHERE THEY ARE FINISHED (`SettingsBringIn`):
     the pickers above, and words or a link pasted there as one save. One
     request id per text, so Save pressed again after a lost answer is the
     same save. */
  const pastedSave = useRef<{ words: string; id: string } | null>(null);
  /* ═══ MANY NOTES AT ONCE (2026-12-29, `BringNotes`) ═══ Three doors, one
     page: a paste in Settings, a file, and a paste in the ordinary note. What
     is chosen joins the line on this device in one write and home says the
     rest, so Settings, or the note, is left as it goes. */
  const [toBring, setToBring] = useState<(NotesToBring & { note?: { id: string; revision: number; text: string }; share?: WaitingShare }) | null>(null);
  /* Settings opened on its bring page, or put away: the menu is begun again. */
  const [menuRound, setMenuRound] = useState<{ n: number; startsAt?: 'bring' | 'people' }>({ n: 0 });
  const myName = auth?.profile?.name;
  const bringNotes = async (texts: string[]) => {
    if (!storageScope || !toBring) return;
    saveSince.current = sinceNow();
    await enqueueBrought(storageScope, pairLast(texts));
    const { note, share } = toBring;
    setToBring(null); answerImport('files');
    if (share) doneWithShare(share);
    else if (note) await leaveForTheLine({ id: note.id, revision: note.revision }, note.text, []);
    else setMenuRound(was => ({ n: was.n + 1 }));
  };
  const pickImports = (files: File[], door: ImportDoor, letGo?: { x: number; y: number }) => {
    const since = sinceNow();
    if (door === 'photos') { startImport(files, door, since, letGo); return; }
    setImportNotice(null); // what the last file could not do is not said over this one
    void siftNotes(files, myName).then(({ rest, notes, others, nothing, unread, ...how }) => {
      if (!readingMountedRef.current) return;
      if (rest.length) startImport(rest, door, since, letGo);
      if (notes.length) setToBring({ notes, ...how });
      if (others || nothing || unread) {
        /* each file is told for itself: an earlier one's end does not end this */
        const said: MessageKey[] = [others ? 'bringOthers' : unread ? 'bringZipUnread' : 'bringNothing'];
        setImportNotice(said);
        importTimers.current.push(window.setTimeout(() => setImportNotice(now => now === said ? null : now), IMPORT_NOTICE_MS));
      }
    });
  };
  /* The bar's photo button is not on the bring page; its two doors are. */
  const importTrouble = useMemo(() => (importNotice ?? []).filter(key => key !== 'worldImportTryPhotoButton' && key !== IMPORT_ALL_IN), [importNotice]);
  const settingsDoors = {
    onArchiveChanged: refreshPersonalArchive,
    onSaveOne: startNewInspiration,
    ...(screenWay ? { onHomeScreen: () => navigate('/home-screen') } : {}),
    /* Nothing in WAKA led to a program's page, where leaving it is too (January 10 walked, 2026-12-30). */
    ...(cohort.seats.length ? { inProgram: { name: cohort.seats.length === 1 ? cohort.seats[0]!.name : '', onOpen: () => navigate(cohort.seats.length === 1 ? `/together/c/${cohort.seats[0]!.id}` : '/together') } } : {}),
    ...(auth?.account?.isAdmin ? { onAdminHub: () => navigate('/admin') } : {}),
    bringIn: storageScope ? {
      state: importRun === 'bringing' ? 'bringing' as const : importLanded ? 'landed' as const : 'idle' as const,
      trouble: importTrouble,
      myName, onSeveral: setToBring, onShareButton: () => navigate('/share-setup'),
      onPhotos: () => importPhotosRef.current?.click(),
      onFiles: () => importFilesRef.current?.click(),
      onWords: async (words: string) => {
        if (pastedSave.current?.words !== words) pastedSave.current = { words, id: crypto.randomUUID() };
        landImported(await bringInWords(words, { profile: storageScope.profileId, requestId: pastedSave.current.id }));
        pastedSave.current = null;
        if (!lead) pollHunch(newestHunch.current);
      },
      onSaves: () => openOverHome('saves'),
    } : undefined,
  };
  /* The reading or the hunch arriving is what the bubble was waiting for. */
  useEffect(() => { if ((lead || hunch) && importRun === 'reading') setImportRun(null); }, [lead, hunch, importRun]);
  const mouthWasOpen = useRef(mouthOpen);
  useEffect(() => {
    if (mouthWasOpen.current && !mouthOpen) freshUnderway.current = false;
    mouthWasOpen.current = mouthOpen;
    if (!mouthOpen && composerDraft.ready && !freshUnderway.current) void composerDraft.resumeLatest(() => !freshUnderway.current);
  }, [mouthOpen, composerDraft.ready, composerDraft.draft.id, composerDraft.resumeLatest]);
  /* LEGACY SPEECH-ENGINE REFUSAL FALLS THROUGH TO THE RECORDER (see `refused` in
     `lib/use-dictation`). When `getUserMedia` itself was denied, `engineRefused`
     is false so we show the permission message instead of failing twice. */
  useEffect(() => {
    if (dictation.engineRefused && supportedRecordingType()) startNotepadRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictation.engineRefused]);
  const sayIntoNewNote = () => {
    setMouthNote('');
    freshNoteFromHome();
    if (!atNow || inField || inSky || !composerDraft.available) { startNewInspiration(); return; }
    simApiRef.current?.toTop();
    if (mouthOpen) mouthFieldRef.current?.focus(); else openMouth();
    if (dictationAvailable()) dictation.start();
    else if (supportedRecordingType()) startNotepadRecording();
  };

  /* THE BAR WAS PRESSED ON THE COHORT'S WEEK (2026-12-28, `lib/bar-handoff`):
     that page wears this bar, and its three doors open this note screen.
     Taken once, when home can write. A voice press arrives after the press
     that made it, so where the browser wants the microphone started inside a
     gesture it stands ready in the note's bar instead, as it does after a
     wind back (`sayIntoNewNote`). */
  const openedOverRef = useRef<string | null>(null);
  const handedRef = useRef({ screenshotIntoNewNote, sayIntoNewNote, startNewInspiration });
  useEffect(() => {
    if (!savedAsItEnded.current || phase !== 'ready' || !composerDraft.ready) return;
    savedAsItEnded.current = false;
    if (!composerHasWords) viewNavigationRef.current.closeComposer();
  }, [phase, composerDraft.ready, composerHasWords]);
  handedRef.current = { screenshotIntoNewNote, sayIntoNewNote, startNewInspiration };
  useEffect(() => {
    if (phase !== 'ready' || !composerDraft.ready) return;
    const press = takeHandedToHome();
    if (!press) return;
    if (appliedViewKey.current !== latestViewKey.current) openedOverRef.current = latestViewKey.current;
    if (press.groupId) setNoteCohortId(press.groupId);
    if (press.kind === 'photos') handedRef.current.screenshotIntoNewNote(press.files, press.momentId);
    else if (press.kind === 'say') {
      /* On iOS/Android Capacitor builds and Safari/WebKit, calling getUserMedia
         from a post-navigation useEffect runs outside the tap gesture and gets
         rejected with NotAllowedError. Open the fresh composer with the mic
         ready in the bar instead, preserving the talk's momentId. */
      const needsDirectGesture =
        isMobileBuild ||
        (typeof navigator !== 'undefined' &&
          /Safari/i.test(navigator.userAgent) &&
          !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/i.test(navigator.userAgent));
      if (needsDirectGesture) {
        freshNoteFromHomeRef.current();
        handedRef.current.startNewInspiration();
      } else {
        handedRef.current.sayIntoNewNote();
      }
      if (press.momentId) setNoteMomentId(press.momentId);
    }
    else {
      /* TYPED WHILE HOME WAS COMING, OVER WORDS ALREADY THERE (2026-12-29):
         they go on the line after them. They were thrown away. */
      const typed = press.words?.trim(), before = draftRef.current.trimEnd();
      if (typed && before.trim()) { draftRef.current = `${before}\n${typed}`; setDraft(draftRef.current); }
      handedRef.current.startNewInspiration(typed);
    }
  }, [phase, composerDraft.ready]);

  /* ═══ THE SAVE RULE, SAID ONCE, AND NOW ACTUALLY ONCE ═════════════════
     `lib/keep-ready.ts` was written so this condition exists in one place,
     and its header spends thirty lines on the two copies that preceded it.
     It then had THREE copies again, and the two new ones were both LOOSER
     than this one:

       `keepIt`'s own guard omitted `dictation.listening` and
       `uploadingMediaId`. So the rule said one thing on the button and a
       weaker thing at the moment of the press — which is the precise
       failure `whyNoSend` was written for, inverted: not a control that
       looks pressable and does nothing, but a control that looks BLOCKED
       and saves anyway when reached by another route.

       `Cmd+Enter` in the notepad and `Enter` in the link field reached
       `keepIt` without consulting the rule at all. The second carried a
       third hand-written copy of its own (`blocked` in
       `InspirationComposer`), which is a DISABLING condition rather than
       the save rule and is documented there as such now.

     Consequence, measured: speak into the note, press `Cmd+Enter`, and a
     save begins carrying only what the engine had already marked final.
     Whatever was mid-utterance is gone. That is the loss the comment under
     `recording` below says this rule exists to prevent, written while the
     keyboard was walking straight past it.

     ONE OBJECT, BUILT HERE, READ TWICE. The press cannot simply reuse the
     rendered answer — it reads the draft store's CURRENT contents, which a
     background flush or another tab may have moved underneath the last
     render, and that is the whole reason `keepIt` asks again rather than
     trusting a disabled attribute. What it must not do is ask a DIFFERENT
     QUESTION. So the fields are enumerated once, in this literal, and the
     press overrides only the ones it has a fresher reading of — a typed
     `KeepReadiness` spread, so a condition added to that interface tomorrow
     is asked at both sites or neither, and the compiler says which. */
  const keepReadiness: KeepReadiness = {
    hasWords: composerHasWords,
    ready: composerDraft.ready,
    saving: Boolean(inspirationSave.pending) || inspirationSave.busy || preparingInspiration,
    uploading: checkingFiles || Boolean(uploadingMediaId),
    /* DICTATING COUNTS AS RECORDING for the purpose of keeping: a sentence
       half-spoken or being transcribed is the same unfinished state as a clip
       half-recorded. */
    recording: recording.phase !== 'idle' || dictation.listening || dictation.transcribing,
    undecidedRecording: Boolean(composerDraft.draft.recordingCandidate),
    invalidFiles: inputMedia.filter(item => item.validationError).length,
    files: inputMedia.length,
    letters: draft.trim().length,
  };
  const [pastedBig, setPastedBig] = useState(false);
  const pastedNotes = useMemo(() => {
    if (!mouthOpen || !(pastedBig || draft.length > KEEP_WORDS_LIMIT)) return null;
    const found = readBrought(draft, auth?.profile?.name);
    return found.kind === 'many' ? found : null;
  }, [mouthOpen, pastedBig, draft, auth?.profile?.name]);
  useEffect(() => { if (!draft) setPastedBig(false); }, [draft]);
  const keepReadinessRef = useRef(keepReadiness); keepReadinessRef.current = keepReadiness;
  const whyNotKeeping = whyNotKept(keepReadiness);
  /* THE BAR'S OWN PREDICATE, FROM THE FILE THAT OWNS THE RULE. This was
     `composerHasWords && whyNotKeeping === null` written out here — which is
     `canKeep`'s body, re-typed, in the one file that had just finished
     arguing that the rule is written once. `canKeep` was exported for this
     and reached by nothing but its own test, so the rule had a fourth copy
     and a dead function stating it correctly. */
  const composerCanKeep = canKeep(keepReadiness);
  /** The one transient line the bar shows while a note is open, in the order
      a person needs it: what went wrong first, then what is happening. The
      recorder's clock is not here — it is a control you press to stop, and
      it already stands in the bar as one. */
  const wrongKey = inputMedia.find(item => item.validationError)?.validationError ?? '';
  const wrongFile = isMessageKey(wrongKey) ? say(wrongKey) : wrongKey;
  const composerState = mouthNote
    /* The line that said Chrome sends speech to its own service stood here,
       first after `mouthNote`; it went at the founder's word (2026-11-10). */
    /* both are catalogue keys, said here in the reader's language */
    || (composerDraft.error ? say(composerDraft.error) : '') || (recording.error ? say(recording.error) : '')
    /* A legacy SpeechRecognition refusal falls through to the recorder above;
       any other dictation error (mic denied, daily limit, no speech, failure)
       speaks here in the reader's language. */
    || (!dictation.engineRefused && dictationErrorKey(dictation.error) ? say(dictationErrorKey(dictation.error)!) : '')
    || (!composerDraft.ready ? say('worldComposerOpening') : '')
    || (uploadingMediaId ? say('worldComposerUploading') : '')
    || (recording.phase === 'idle' && recording.notice ? say(recording.notice) : '')
    /* A DEAD SAVE SAYS WHY: too many files is no one file's fault, so no tile
       marks it, and Save's `title` is not on a phone (2026-12-28). */
    || (whyNotKeeping === 'worldComposerTooManyFiles' || whyNotKeeping === 'worldComposerTooLong' ? say(whyNotKeeping) : '')
    /* AND A FILE THAT CANNOT GO (2026-12-29): an empty or unreadable one was
       ringed, Save went dim, and why was in a `title` no thumb can open. */
    || (whyNotKeeping === 'worldComposerFixFiles' ? `${wrongFile} ${say(whyNotKeeping)}`.trim() : '')
    /* "Unsaved changes" WENT (2026-11-08). It sat between the tools and
       Save in the note bar, crowding the row on a 375px phone, and said what
       Save's own brightness already says (Law 4): full ink means there is
       something to keep. "Saving…" stays — that one is news. */
    || (preparingInspiration || inspirationSave.busy ? say('worldSaving') : '');
  /* A wait is the three lights; anything else is a sentence, on its own line. */
  const composerWaits = [say('worldComposerOpening'), say('worldComposerUploading'), say('worldSaving')].includes(composerState);

  /** Where this save goes if the choice is on: under the talk on the clock at the press, or under none. */
  const cohortChoiceRef = useRef<() => { groupId: string; momentId: string | null } | null>(() => null);
  cohortChoiceRef.current = () => (noteInCohort && activeCohortSeat ? { groupId: activeCohortSeat.id, momentId: momentAt(activeCohortSeat.moments, Date.now())?.id ?? null } : null);
  /** The save is safe in the line on this device, so the note lets go of it as
      it would of one that landed. Words written since stay on the page. */
  const pressedAt = useRef(0);
  const leaveForTheLine = async (pressed: { id: string; revision: number } | undefined, text: string, keys: string[], byPress = true) => {
    if (!memoryScope) return;
    const since = byPress && saveSince.current || sinceNow();
    /* THE PAGE WENT WHILE THIS WAS BEING HANDED OVER (2026-12-29): the session
       ended with the press. Its words are in the line now, so what the phone
       still holds of them goes too, or coming back shows them unsaved and a
       second press saves them twice. Only this very revision, never newer words. */
    const letGo = async () => {
      const gone = !pressed || await settleInspirationMediaDraft(memoryScope, pressed.id, pressed.revision, 'waiting').catch(() => true);
      if (gone) settleInspirationDraft(profileStorageKey(memoryScope, 'draft'), text, text);
    };
    if (!readingMountedRef.current) return letGo();
    const { remaining, preserveNewer } = await settleSubmittedInspiration({ accountId: memoryScope.accountId, profileId: memoryScope.profileId, draft: pressed, text, keys }, 'waiting', () => {});
    if (!readingMountedRef.current) return letGo();
    setMouthNote(''); setChatPasted(false); since.say('');
    if (remaining || preserveNewer || composerDraft.current.current.media.length) return;
    /* The press is answered, and with the truth: not "Saved" yet. */
    /* One nobody pressed here (another tab's, or from before this page) says it only where nothing is read. */
    if (weekOutboxWaiting(memoryScope) && (byPress || !somethingIsRead.current())) since.say(waitLine, !somethingIsRead.current());
    /* The window a share opened stays: the save has not arrived yet. */
    setMouthOpen(false); setShareArrived(false); closeAfterSave.current = false; shareTaken.current(); shareTaken.current = () => undefined;
    viewNavigationRef.current.closeComposer();
  };
  /** A save that set out and got no answer goes on in the line under its own
      id. It may have arrived: the line asks before it sends anything again. */
  const handingOver = useRef('');
  const goOnWaiting = async (intent: AuthoredSaveIntent, refused = false) => {
    if (!memoryScope || handingOver.current === intent.requestId) return;
    handingOver.current = intent.requestId;
    const owner = memoryScope;
    try {
      const keys = intent.input.attachments?.flatMap(item => item.type === 'link' ? [] : [item.key]) ?? [];
      const row = keys.length && intent.draft ? await loadInspirationDraft(owner, intent.draft.id).catch(() => null) : null;
      const media = row?.media.filter(item => item.uploaded && keys.includes(item.uploaded.key)) ?? [];
      await enqueueWeekSaves(owner, [{ text: intent.input.text, media, sent: { requestId: intent.requestId, input: intent.input }, ...(refused ? { refused: true as const } : {}) }],
        takeCohortChoice(owner, intent.draft));
      if (memoryScopeRef.current?.profileId !== owner.profileId || !inspirationSave.release(intent.requestId)) return;
      await leaveForTheLine(intent.draft, intent.input.text, keys, pressedAt.current > 0 && intent.createdAt >= pressedAt.current);
    } catch { /* this device cannot keep it in the line: it stays in the note, which says so and offers to try again */ }
    finally { handingOver.current = ''; }
  };
  const goOnWaitingRef = useRef(goOnWaiting); goOnWaitingRef.current = goOnWaiting;
  useEffect(() => {
    const intent = inspirationSave.pending;
    if (!intent || intent.acknowledged) return;
    if (inspirationSave.phase === 'rejected') {
      /* REFUSED: said on the page its words are still on, which can save
         again at once. Away from that page it is kept in the line's refused
         place, said above the bar, and stops nothing. */
      const live = composerDraft.current.current.text.trim();
      if (mouthOpen && (!live || live === intent.input.text.trim())) {
        const why = say('worldSaveRejected');
        inspirationSave.editRejected(); setMouthNote(why);
      } else void goOnWaitingRef.current(intent, true);
      return;
    }
    if (inspirationSave.phase === 'uncertain' && !inspirationSave.busy) { void goOnWaitingRef.current(intent).then(() => { if (memoryScopeRef.current) outboxTryFailed(memoryScopeRef.current); }); return; }
    if (!inspirationSave.busy) return;
    const timer = window.setTimeout(() => { void goOnWaitingRef.current(intent); }, Math.max(0, pressedAt.current + directFor(intent.input.text) - Date.now()));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspirationSave.pending, inspirationSave.phase, inspirationSave.busy]);

  const keepIt = useCallback(async () => {
    let text = writing(draftRef.current);
    const initialMedia = composerDraft.current.current.media;
    const pendingLink=composerDraft.current.current.linkText??'';
    try{text=inspirationWithPendingLink(text,pendingLink);}catch{setMouthNote(say('worldComposerInvalidLink'));return;}
    /* ═══ ONE COPY OF THE RULE, ASKED AGAIN AT THE MOMENT OF THE PRESS ══
       These were five hand-written guards — three of them with their own
       English sentences typed inline, none of them the same text as the
       disabled state on the button above them. `whyNotKept` is now the only
       statement of what blocks a save, so the bar's Save and this function
       cannot disagree about whether a press should do anything.

       IT IS STILL ASKED HERE, and that is not belt-and-braces. The button's
       answer was computed on the last render; this reads the draft store's
       CURRENT contents, which a background flush or another tab may have
       moved underneath it. A disabled button is a courtesy — this is the
       actual gate.

       SILENT WHEN THERE IS NOTHING TO KEEP, as before: a blank note's Save
       does not exist, so a press cannot arrive from one, and a complaint
       about having written nothing is not worth saying. */
    const media = inspirationInputMedia(text, initialMedia);
    const rendered = keepReadinessRef.current;
    const blocked = whyNotKept({
      ...rendered,
      /* THE FRESHER READINGS, AND ONLY THOSE. Each line below is the SAME
         condition as the one it overrides, read from the ref the draft store
         writes rather than from the last render's state — never a different
         condition, and never one the rendered answer did not also ask.
         `recording` and `ready` are deliberately absent: `dictation.listening`
         and `composerDraft.ready` are state, so any change to either has
         already produced the render this object was built in. */
      hasWords: Boolean(text || initialMedia.length),
      saving: rendered.saving || preparingInspirationRef.current,
      uploading: rendered.uploading || Boolean(checkingFilesCount.current),
      undecidedRecording: Boolean(composerDraft.current.current.recordingCandidate),
      invalidFiles: initialMedia.filter(item => item.validationError).length,
      files: media.length,
      letters: text.length,
    });
    if (blocked) { setMouthNote(say(blocked)); return; }
    if (!text && !initialMedia.length) return;
    if(pendingLink.trim()){
      composerDraft.setText(text);composerDraft.setLinkText('');draftRef.current=text;setDraft(text);
    }
    /* What was begun and left empty goes from the page too: a page that holds
       other words than were saved is taken for the next one, and stays up. */
    else if(text!==draftRef.current.trim()){composerDraft.setText(text);draftRef.current=text;setDraft(text);}
    if (offlineRef.current) {
      birthInspiration(`kept-${Date.now().toString(36)}`, text, Date.now());
      draftRef.current = ''; writeProfileText(memoryScope, 'draft', ''); setDraft(''); setMouthOpen(false); return;
    }
    const inCohort = cohortChoiceRef.current();
    preparingInspirationRef.current = true; setPreparingInspiration(true); setMouthNote('');
    const epoch = ++composerEpoch.current, controller = new AbortController(); uploadController.current = controller;
    const current = () => { if (controller.signal.aborted || composerEpoch.current !== epoch) throw new Error('Save owner changed'); };
    pressedAt.current = Date.now(); saveSince.current = sinceNow(); setPressedSave(true); const help = atWallRef.current.kind === 'self' ? helpIn(text) : null; if (help) helpWaits.current = orHeard(helpWaits.current, help); if (help || isHard(text)) hardWaits.current = true;
    const arrivedVia = shareArrived ? 'share' as const : chatPasted ? 'chat' as const : undefined;
    /* A picture still going up after this long goes on by itself. */
    let late = false;
    const patience = window.setTimeout(() => { late = true; controller.abort(); }, directFor(text));
    try {
      const flushing = keepDraft();
      // Words and files are the snapshot taken by the press. Only our own
      // upload receipts advance its revision; human edits belong to the next draft.
      const pressedDraft = composerDraft.current.current;
      const submittedReference = { id: pressedDraft.id, revision: pressedDraft.revision };
      await flushing;
      if (!late) current();
      /* ═══ ONE SAVE WAITING NEVER STOPS THE NEXT (2026-12-28) ═══ With no
         network, or behind saves already waiting, this one joins the line on
         this device and the note is free at once. It is the same line for a
         save that set out and got no answer (`goOnWaiting`, below). */
      const wait = async () => {
        if (!memoryScope || composerEpoch.current !== epoch) return;
        await composerDraft.flush().catch(() => undefined);
        const receipts = new Map(composerDraft.current.current.media.map(item => [item.id, item.uploaded]));
        const files = initialMedia.map(item => ({ ...item, uploaded: item.uploaded ?? receipts.get(item.id) }));
        await enqueueWeekSaves(memoryScope, [{ text, media: files, ...(arrivedVia ? { arrivedVia } : {}), ...(noteMomentId ? { fromMoment: noteMomentId } : {}) }], inCohort);
        if (composerEpoch.current !== epoch) return;
        await leaveForTheLine(submittedReference, text, files.flatMap(item => item.uploaded ? [item.uploaded.key] : []));
      };
      if (late || (memoryScope && (navigator.onLine === false || weekOutboxWaiting(memoryScope, true)))) {
        try { await wait(); return; }
        catch (reason) { if (late) throw reason; /* this phone cannot hold the line: it is sent, and sent again, from this page */ }
      }
      let submittedMedia = initialMedia;
      if (initialMedia.some(item => item.blob && !item.uploaded)) {
        try { submittedMedia = await uploadDraftFiles(initialMedia, controller, current, submittedReference); }
        catch (reason) {
          if (composerEpoch.current !== epoch || !(late || mayStillArrive(reason))) throw reason;
          await wait(); if (!late && memoryScope) outboxTryFailed(memoryScope); return;
        }
      }
      const input = inspirationBody(text, submittedMedia, arrivedVia, noteMomentId ?? undefined);
      if ((input.attachments?.length ?? 0) > KEEP_FILE_LIMIT) throw new DraftProblem('worldComposerTooManyFiles');
      await keepDraft();
      if (late) { await wait(); return; }
      current();
      /* The door, counted weekly and never shown: a note that began as a share. */
      if (storageScope) chooseCohortForSave(storageScope, submittedReference, inCohort);
      inspirationSave.start({ operation: 'inspiration', input, draft: submittedReference });
      setChatPasted(false);
      saveSince.current?.say('');
    } catch (reason) {
      /* An `ApiError` here is the SAVE refusing (uploads throw their own
         `DraftProblem('worldComposerUploadFailed')` by now), so it is said as
         a failed save, not an upload. */
      if (composerEpoch.current === epoch) sayMouthProblem(draftProblem(reason, 'worldComposerSaveFailed'));
    }
    finally { window.clearTimeout(patience); if (composerEpoch.current === epoch) { preparingInspirationRef.current = false; setPreparingInspiration(false); setUploadingMediaId(null); } }
  }, [inspirationSave.pending, inspirationSave.busy, inspirationSave.start, composerDraft, recording.phase, say, shareArrived, chatPasted, noteMomentId]);

  /* ═══ A VOICE NOTE IS SAVED BY THE PRESS THAT ENDS IT (2026-12-30) ═══ Done
     closed the listening and Save stood under it, one press more for the same
     thing. The last words are waited for, then it is the note's own save, once
     home has heard that the microphone is off (`keepReadiness.recording`). */
  const [spokenDone, setSpokenDone] = useState(false);
  const saveSpoken = () => { void dictation.finish().then((ok) => { if (ok) setSpokenDone(true); }); };
  useEffect(() => {
    if (!spokenDone || dictation.active || recording.phase !== 'idle') return;
    setSpokenDone(false);
    if (mouthOpen) void keepIt();
  }, [spokenDone, dictation.active, recording.phase, mouthOpen, keepIt]);
  /* AND SO IS A RECORDING, where the phone cannot write words down: Save, in
     its own seat, ends it and saves it. Done still only ends it, for a line to
     be written with it. One that came to nothing says why, and saves nothing. */
  const saveRecorded = () => {
    const clips = () => composerDraft.current.current.media.filter(item => item.type === 'audio' && !item.validationError).length, had = clips();
    void recording.stop().then(() => { if (clips() > had) setSpokenDone(true); });
  };

  /* ═══ A SHARE KEPT IN ONE PRESS (journeys audit, item 5, 2026-12-06) ═══
     "Just save it" in the bubble, beside "Add words": the share goes into the
     notepad as "Add words" puts it there, and is kept the moment the notepad
     is open, by the notepad's own save (`keepIt`), so a failure is said where
     every failed save is. Offered only on an empty notepad: a share is never
     folded into words someone is still writing without their reading it. */
  const keepShareOnOpen = useRef<string | null>(null);
  const sharePickRef = useRef<HTMLInputElement>(null);
  const saveOfferedShare = useCallback(() => {
    if (!offeredShare) return;
    if (!offeredShare.pictures.length && (draftRef.current.trim() || composerDraft.current.current.media.length)) return;
    takeOfferedShare();
    /* Kept by itself only when the page holds the share and nothing else: a
       draft that could not be set aside is theirs to read first. */
    if (draftRef.current === offeredShare.text && composerDraft.current.current.media.length === offeredShare.pictures.length) keepShareOnOpen.current = offeredShare.text;
  }, [offeredShare, composerDraft, takeOfferedShare]);
  useEffect(() => {
    const words = keepShareOnOpen.current;
    if (words === null || !mouthOpen || draft !== words) return;
    keepShareOnOpen.current = null;
    void keepIt();
  }, [mouthOpen, draft, keepIt]);

  /* ═══ THREE DOORS INTO ONE DRAFT ═══════════════════════════════════════
     'photo' is the chooser, the drop and the paste: every file is sniffed.
     'audio' is the recorder's own clip. 'file' is the ＋'s "Add file"
     (2026-10-16): `inspectAttachmentFile` reads the name and the declared
     type against the server's list and the 25 MB cap, BEFORE anything is
     uploaded. A photo chosen through "Add file" is still a photo, so it is
     handed to the sniffer and kept as one — a picture shown as a filename
     would be the tile describing the thing instead of showing it.

     A FILE IS STORED UNDER THE TYPE IT WAS CHECKED AS. Browsers report no
     type for a `.md` and a vendor alias for a `.csv`; the upload presigns
     with `blob.type`, so the blob is re-wrapped with the verdict's type and
     every later step — presign, PUT, the save — says the same thing. */
  const addInspirationFiles = async (files: File[], door: 'photo' | 'audio' | 'file' = 'photo') => {
    const audio = door === 'audio';
    const epoch = fileOwnerEpoch.current;
    checkingFilesCount.current += 1; setCheckingFiles(true);
    const accepted: InspirationDraftMedia[] = [], problems: string[] = [];
    try {
      for (const file of files) {
        try {
          /* Each refusal says its own reason — "couldn't keep this" for an
             empty file, a huge one and a PDF alike told nobody what to do. */
          if (audio && !file.size) throw new DraftProblem('worldRecordingEmpty');
          if (audio && file.size > 25 * 1024 * 1024) throw new DraftProblem('worldRecordingFileTooLarge');
          if (audio && !file.type.startsWith('audio/')) throw new DraftProblem('worldRecordingNotAudio');
          const verdict = door === 'file' ? inspectAttachmentFile(file) : null;
          if (verdict?.kind === 'file') {
            if (epoch !== fileOwnerEpoch.current) return;
            /* NO NAME IS KEPT AS NO NAME: "File" is said on the tile
               (`attachmentLabel`), never saved as this file's name. */
            accepted.push({ id: crypto.randomUUID(), type: 'file', ...(file.name ? { name: file.name.slice(0, 255) } : {}),
              blob: file.type === verdict.contentType ? file : new File([file], file.name, { type: verdict.contentType, lastModified: file.lastModified }) });
            continue;
          }
          const checked = audio ? file : await inspectInspirationPhoto(file);
          if (epoch !== fileOwnerEpoch.current) return;
          accepted.push({ id: crypto.randomUUID(), type: audio ? 'audio' : 'image', ...(checked.name ? { name: checked.name.slice(0, 255) } : {}), blob: checked });
        } catch (reason) {
          /* A REFUSED FILE STAYS ON THE SHELF, MARKED, as a refused photo
             does — so the person sees which one and can take it off. The
             reason is said in their language: `FileRefused` carries a code. */
          if (reason instanceof FileRefused) {
            accepted.push({ id: crypto.randomUUID(), type: 'file', ...(file.name ? { name: file.name.slice(0, 255) } : {}), blob: file,
              /* the KEY, not the sentence: this lands in the durable draft,
                 and a sentence stored there stays in the language it was
                 written in. It is said where the tile renders. */
              validationError: reason.reason === 'too_large' ? 'worldAttachTooLarge' : reason.reason === 'empty' ? 'worldPhotoEmpty' : 'worldAttachUnsupported' });
            continue;
          }
          /* A KEY, kept on the draft and said at render (see above). A
             `PhotoRefused` carries one; `reason.message` used to put that
             key itself on the tile. */
          const problem = reason instanceof PhotoRefused ? reason.reason : draftProblem(reason, 'worldAttachUnsupported');
          if (!audio) accepted.push({ id: crypto.randomUUID(), type: 'image', ...(file.name ? { name: file.name.slice(0, 255) } : {}), blob: file, validationError: problem });
          else problems.push(`${file.name}: ${say(problem)}`);
        }
      }
      if (epoch !== fileOwnerEpoch.current) return;
      const media = composerDraft.current.current.media;
      if (audio && media.some(item => item.type === 'audio')) { setMouthNote(say('worldRecordingOnlyOne')); return; }
      if (accepted.length && composerDraft.setMedia([...media, ...accepted])) await composerDraft.flush();
      setMouthNote(problems.join(' '));
    } catch (reason) {
      if (epoch === fileOwnerEpoch.current) sayMouthProblem(draftProblem(reason));
    } finally {
      if (epoch === fileOwnerEpoch.current) { checkingFilesCount.current -= 1; setCheckingFiles(checkingFilesCount.current > 0); }
    }
  };
  onRecorded.current = async file => {
    const hasRecording = composerDraft.current.current.media.some(item => item.type === 'audio');
    if (!file.size || file.size > 25 * 1024 * 1024 || !file.type.startsWith('audio/')) {
      setMouthNote(say(hasRecording ? 'worldRecordingKeepFailedKept' : 'worldRecordingKeepFailed')); return;
    }
    if (!hasRecording) return addInspirationFiles([file], 'audio');
    composerDraft.setRecordingCandidate({ id: crypto.randomUUID(), type: 'audio', name: file.name, blob: file });
    try { await composerDraft.flush(); setMouthNote(''); }
    catch (reason) { sayMouthProblem(draftProblem(reason)); }
  };

  const saveAsDraftRef = useRef(saveAsDraft); saveAsDraftRef.current = saveAsDraft;
  const onMouthKey = useCallback(
    (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
      /* The world's keyboard lives on `window` and claims the arrows, Escape
         and preventDefault with them. A field's keys are the field's: this
         stops the native event before it ever reaches that listener, so the
         caret moves, and Escape closes the mouth rather than a reading. */
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        /* ESCAPE IS LATER (2026-11-30, the J boards): it keeps the draft and
           goes home, as the word "Later" does. A question already open is
           put away instead. */
        if (leaveAskingRef.current) { setLeaveAsking(false); return; }
        saveAsDraftRef.current();
        return;
      }
      if (e.key !== "Enter") return;
      /* THE COMPOSITION GUARD, AND IT IS NOT OPTIONAL.
         Hangul is composed inside the field one jamo at a time, and the Enter
         that COMMITS the syllable in progress is the same Enter that would
         send the sentence. Without this the first Enter of every Korean
         sentence keeps a fragment. `isComposing` is the modern fact; keyCode
         229 is the same fact spelled the way several IMEs still spell it. */
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || e.keyCode === 229) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      void keepIt();
    },
    [saveAsDraft, keepIt],
  );

  /* The field is exactly as tall as what is in it. It hangs off the seam and
     grows UPWARD, so the words stay the same distance above the ground the
     orb will drop into however many lines they wrap to.

     EXCEPT ON THE PAGE, WHERE THE PAGE OWNS THE HEIGHT — and this is not a
     preference, it is the reason the old sheet kept coming out the size of the
     text inside it. An inline `style.height` outranks every stylesheet in the
     document, cascade layers included, so the stated depth was being
     overwritten on each keystroke by whatever the words happened to measure.
     Releasing the inline value hands the height back to the CSS: the well
     stretches to the viewport the moment the note goes long, rather than
     growing line by line until it hits a ceiling. */
  useLayoutEffect(() => {
    const el = mouthFieldRef.current;
    /* THE WRITING PAGE'S FIELDS SIZE THEMSELVES (`ComposeBlocks`, one owner):
       clearing their height here hid every line after the first. */
    if (!el || el.classList.contains('waka-compose-field')) return;
    if (mouthLong) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, mouthOpen, mouthLong]);

  useEffect(() => {
    if (!mouthOpen) return;
    const el = mouthFieldRef.current;
    if (!el || wordsAreComing()) return;
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, [mouthOpen]);

  /* CROSSING THE BOUNDARY MUST NOT DROP THE PEN. The page face is a portal
     (`withMouthLayer`) and the quick line is not, so the keystroke that
     carries the words across the long-note line REMOUNTS the field — and a
     remount blurs it, which sent the very next key to the world instead of
     the sentence (found live: Escape after shrinking a draft closed
     nothing). The mouth-open effect above cannot catch it because the mouth
     never closed. This one runs on the flip itself, and only when the field
     actually lost focus, so it never fights the effect above: reopening
     focuses to the end there, crossing the line refocuses to the caret the
     last keystroke recorded here. */
  useEffect(() => {
    if (!mouthOpen) return;
    const el = mouthFieldRef.current;
    /* A page field's caret is its own (`ComposeBlocks` puts it back). */
    if (!el || document.activeElement === el || el.classList.contains('waka-compose-field')) return;
    el.focus();
    const at = Math.min(mouthCaretRef.current, el.value.length);
    el.setSelectionRange(at, at);
  }, [mouthPage, mouthOpen]);

  /* `?? groupBallsRef.current.get(panelId)` stood between these two: a room's
     orbs lived in their own index, built per run of the loop and cleared in
     its teardown, so the pour's `byId` genuinely did not hold them. One index
     and one detached fallback now. */
  const panelBall = panelId
    ? ballsRef.current?.byId.get(panelId)
      ?? (detachedInspiration?.ball.id === panelId ? detachedInspiration.ball : null)
    : null;
  /* `panelIsGroup` AND `panelCanReflect` ARE GONE, AND THEY WERE THE SAME
     QUESTION. A room orb opened a different card: whisper attribution
     instead of a date, a cited-by sentence, and — for another member's save
     — no reflect, no edit, no delete, no step-to-the-next-memory, because
     none of those are yours to do to somebody else's memory. The test was
     `panelBall.col !== undefined`, and `col` is only ever set by
     `makeGroupInspirationBall`. Nothing calls that from this file now
     (founder, 2026-10-12: "방 없애"), so every orb this panel can open is
     one of your own and every branch resolved the same way. Fourteen sites
     collapsed; the eight the room branch owned are deleted outright. */
  const panelHasReflection = (panel?.detail
    ? panel.detail.reflections.some((item) => !item.skipped && item.answer)
    : (panelBall?.reflections ?? 0) > 0);
  /* WHETHER ANYTHING WAS READ OUT OF THIS MEMORY. `roots` is the count of
     signals standing on it — the same number the field grades its light by —
     so the question "does deleting this cost anything a person cannot see"
     is already answered on the orb, with no extra request. Zero means the
     delete is silent; anything else opens the ask. */
  const panelPowersSignal = (panelBall?.roots ?? 0) > 0;

  /**
   * THE MEMORY BEFORE THIS ONE, AND THE ONE AFTER — from the card itself.
   *
   * Reading a second memory meant closing the first, finding another orb in a
   * field that had just re-lit, and tapping it: three gestures and a search to
   * do the most ordinary thing there is, which is read on (founder,
   * 2026-08-25: "add option to move between inspirations from the card
   * itself").
   *
   * IN THE GROUND'S OWN ORDER, which is when you kept them — oldest to newest,
   * the same order the field lays them out in and the same order the dial
   * winds through. Any other order would be a second, invisible arrangement of
   * the same things.
   *
   * ONLY WITHIN THE WALL YOU ARE STANDING ON, and only over memories that
   * exist at the moment the dial is wound to: stepping out of the ground you
   * are looking at, or into a memory that has not happened yet, is not a step,
   * it is a teleport. Null at either end — the ends of an archive are real and
   * the row simply loses that half rather than wrapping, which would make
   * "the oldest" and "the newest" impossible to feel.
   */
  /** Whether an open card answered a left/right key — written every render,
      read by the world's key listener. See the assignment below. */
  const panelArrowRef = useRef<(dir: -1 | 1) => boolean>(() => false);
  /**
   * WHICH CARET THE KEY JUST PRESSED (founder, 2026-08-27: "using keyboard to
   * move left and right should brighten the respective button as well
   * temporarily").
   *
   * The arrows do what the carets do, and until now they did it invisibly:
   * the card's contents changed and the control that means that change sat
   * there unlit, so the keyboard and the pointer were two different
   * instruments for one act. Light is the only meaning channel this world
   * has — so the key lights the caret it pressed, briefly, the same way
   * noticing a member lights the member.
   */
  const [caretLit, setCaretLit] = useState<-1 | 1 | null>(null);
  useEffect(() => {
    if (caretLit === null) return undefined;
    const id = window.setTimeout(() => setCaretLit(null), 420);
    return () => window.clearTimeout(id);
  }, [caretLit]);

  const panelNeighbours = useMemo<{ prev: string | null; next: string | null }>(() => {
    if (!panelId) return { prev: null, next: null };
    const here = (inspirations ?? []).filter((c) => c.capturedMs <= TRef.current);
    if (here.length < 2) return { prev: null, next: null };
    const order = [...here].sort(
      (a, b) => a.capturedMs - b.capturedMs || a.id.localeCompare(b.id),
    );
    const at = order.findIndex((c) => c.id === panelId);
    if (at < 0) return { prev: null, next: null };
    return {
      prev: at > 0 ? (order[at - 1] as { id: string }).id : null,
      next: at < order.length - 1 ? (order[at + 1] as { id: string }).id : null,
    };
    /* `panelId` and the archive are the whole of it: the neighbours change
       when the archive does or when you step, and nothing else. */
  }, [panelId, inspirations]);

  /**
   * WHICHEVER ROUTE MOVED THE CARD, THE CARET THAT MEANS IT LIGHTS.
   *
   * There are three ways to page — the world's arrows, the reach's arrows,
   * and the carets themselves — and they do NOT share a function: the reach
   * calls the simulation's `select` directly, which is why the first version
   * of this (written beside the arrow keys, then inside `stepToMemory`) lit
   * nothing whenever the ground held focus. So this watches the one thing
   * all three change: which memory the card is showing. If the new one is
   * the neighbour the old one had, the caret pointing that way lights.
   *
   * Opening a memory out of the field lights nothing, correctly — a tap on
   * an orb is not a step, and nothing about the carets explains it.
   */
  const steppedFromRef = useRef<{ id: string | null; prev: string | null; next: string | null }>({
    id: null,
    prev: null,
    next: null,
  });
  useEffect(() => {
    const was = steppedFromRef.current;
    if (panelId && was.id && panelId !== was.id) {
      if (panelId === was.prev) setCaretLit(-1);
      else if (panelId === was.next) setCaretLit(1);
    }
    steppedFromRef.current = {
      id: panelId,
      prev: panelNeighbours.prev,
      next: panelNeighbours.next,
    };
  }, [panelId, panelNeighbours.prev, panelNeighbours.next]);

  /**
   * The two carets, built once and shown at the foot of BOTH faces of the card
   * — reading and editing. An end of the archive simply has no caret rather
   * than an inert one: a control that looks live and does nothing teaches that
   * the surface is broken, and the ends of what you have kept are real.
   */
  /**
   * THE ARROWS READ THE CARD WHILE A CARD IS OPEN (founder, 2026-08-27: "let
   * user be able to use keyboard to move left and right for the inspiration
   * cards"). The carets at the foot were the only way to page and they need a
   * pointer; the reach's arrows only work while the reach holds focus, which
   * a card opened by tapping an orb never has.
   *
   * Left is older and right is newer — the directions the carets point and
   * the ones the reach walks, so one meaning per axis survives. Answered
   * through a ref because the world's key listener is bound once, far above
   * where the neighbours are known.
   *
   * Returns whether the card took the key. At the ends of the archive it
   * still takes it: pressing past the oldest memory must not quietly become
   * travel to somebody else's wall.
   */
  panelArrowRef.current = (dir) => {
    if (!panelId) return false;
    const id = dir === -1 ? panelNeighbours.prev : panelNeighbours.next;
    /* lit even at the ends, where there is no neighbour to step to and
       `stepToMemory` never runs: the press happened, and a control that
       stays dark when you press it reads as one that did not hear you */
    if (!id) setCaretLit(dir);
    /* called from a key event, long after `stepToMemory` is defined below */
    if (id) stepToMemory(id);
    return true;
  };
  const panelStepCarets = (
    <>
      {panelNeighbours.prev ? (
        <button
          type="button"
          aria-label={say('worldStepBack')}
          title={say('worldStepBack')}
          className={caretLit === -1 ? "jar-caret-lit" : undefined}
          onClick={() => stepToMemory(panelNeighbours.prev)}
        >
          <span className="jar-caret jar-caret--left" aria-hidden="true" />
        </button>
      ) : null}
      {panelNeighbours.next ? (
        <button
          type="button"
          aria-label={say('worldStepForward')}
          title={say('worldStepForward')}
          className={caretLit === 1 ? "jar-caret-lit" : undefined}
          onClick={() => stepToMemory(panelNeighbours.next)}
        >
          <span className="jar-caret jar-caret--right" aria-hidden="true" />
        </button>
      ) : null}
    </>
  );

  /**
   * Step to a neighbour without closing what is open — one gesture, in place.
   *
   * `editing` is declared further down and cannot be closed over here, so the
   * words are left through a ref. That is not a workaround: leaving an open
   * caret behind is a CORRECTNESS rule — an edit still open over the memory
   * you have just stepped away from would be typed into the wrong one — and a
   * rule that has to hold cannot depend on where in this file a hook happens
   * to sit.
   */
  const leaveWordsRef = useRef<() => void>(() => {});
  /** Set while a step is in flight, so the panel effect can tell paging
      through the card from opening a different memory out of the field. */
  const steppingRef = useRef(false);

  /**
   * AN OPEN EDIT IS ABANDONED BY EVERY ROUTE OUT OF ITS CARD, NOT JUST ONE.
   *
   * `stepToMemory` has always left the words behind, and while the carets were
   * the only way to swap the card mid-edit that was the whole rule. The carets
   * became `save` on 2026-08-25 (founder), which leaves the FIELD as the
   * remaining way — and tapping another orb runs none of `stepToMemory`.
   *
   * WHAT THAT COSTS IS NOT THE CARET. Both the edit field and the editing
   * footer are gated on `editing.open.id === panelId`, so the words never
   * appear over the wrong memory; that much was already safe. It is the
   * READING footer that breaks, because it is gated on `!editing.open` — so a
   * card opened while an edit is still held for some other memory renders
   * NEITHER footer: no reflect, no ways on, no delete. An edit left behind on
   * a card you can no longer see silently strips the next card of everything
   * it offers.
   *
   * A change of selection always abandons an edit, because an edit is always
   * about the memory on screen. One rule for every route, rather than a line
   * remembered per way in.
   */
  useEffect(() => {
    leaveWordsRef.current();
  }, [selectedId]);

  const stepToMemory = useCallback((id: string | null) => {
    if (!id) return;
    leaveWordsRef.current();
    setForget({ id: null, step: "rest" });
    steppingRef.current = true;
    /* AND THE GROUND FOLLOWS THE CARD (founder's recording, 2026-08-25: "the
       balls in the back should reflect which ball we're moving to").

       This set React's `selectedId` and nothing else. The loop mirrors that
       ref, so the FIELD dimmed correctly — every other orb sank — but the one
       you had stepped to was never held: `select()` is what lights an orb,
       leans the companion toward it and takes the hold, and it was never
       called. So paging through the card moved the words and left the light
       on whichever orb you had originally tapped.

       `select` sets `selectedId` itself, so this replaces the setter rather
       than joining it. It cannot toggle the selection off by accident: React
       state has not committed yet, so the ref it compares against is still
       the memory being stepped AWAY from. The bare setter stays as the
       fallback for the fixture, which has no simulation behind it. */
    const sim = simApiRef.current;
    if (sim) sim.select(id);
    else setSelectedId(id);
  }, []);

  /* ---------------- reflect ----------------
     The panel is the memory and ONE action. Reflecting happens here rather
     than somewhere else because leaving the jar to answer a question about a
     memory is how a second beat never happens: the API takes a question and
     an answer against the saved signal's own id, so the whole loop fits
     inside the card. */
  const [reflectOpen, setReflectOpen] = useState(false);
  /**
   * THE MEMORY A STANDALONE REFLECTION IS ABOUT.
   *
   * A card reflection is bound to whatever card is open, which is right for the
   * card's own verb. Reflecting from the MOUTH has no card: you kept
   * something and were asked about it, and dragging the whole reading panel
   * open to hold one question puts a memory's words, its verbs, its date and
   * its visibility on screen around a textarea (founder, 2026-08-25: "have
   * reflect workflow in modal"). Null unless the mouth asked.
   */
  /**
   * FROM KEEPING A THING TO TALKING ABOUT IT.
   *
   * Founder: "from saving inspirations to going into a chat experience should
   * actually feel quite natural... having a separate entry point into saving
   * an inspiration versus talking about it with WAKA shouldn't be separate."
   *
   * (For one day, 2026-12-26, home's bar took a question too and read a
   * trailing "?" as one: "one box". The founder withdrew it with the bar's
   * typing on 2026-12-27; this note stands whole again.)
   *
   * It is not a second entry point and it is not a mode on the box. The box
   * has one job and never asks you to classify what you are about to type —
   * that hesitation would land on the save, which is the one act that must
   * have none. Saving is a deposit; talking is a withdrawal; a box that might
   * do either makes you decide which before you have written anything.
   *
   * So talking is a CONSEQUENCE of keeping. You keep something, the creature
   * says what it did, and that moment carries one way forward. Pressing it
   * opens a conversation that already has a subject — your own words, sent as
   * the first thing said, with a reply asked for. Which is also why there is
   * no blank "talk to WAKA" room worth having: a conversation with no subject
   * is the one kind this product cannot be better at than anything else.
   *
   * IGNORING IT COSTS NOTHING. The receipt is as skippable as it was before;
   * this adds a door beside it, not a question in front of it.
   */
  /** Whether this input can drag at all, which decides what the box offers. */
  const [touchOnly, setTouchOnly] = useState(
    () => window.matchMedia?.('(pointer: coarse)').matches ?? false,
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    if (!mq) return;
    const change = () => setTouchOnly(mq.matches);
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, []);
  const [talking, setTalking] = useState(false);
  /* ═══ WHAT YOU CHAT ABOUT COMES FROM WAKA'S SIDE (founder, 2026-11-12:
     "the thing that I wanted to chat about shouldn't come from me, it should
     come from the other person, the sender, on the left side") ═══ A read,
     the creature's own line, or a save you just made opens a new chat in
     place with that on WAKA's side; you reply. A save is held up as a card
     and pinned to the chat (its id goes with the first send, so the reply
     reads it); a line is WAKA's first turn. */
  const chatScopeRef = useRef(storageScope); chatScopeRef.current = storageScope;
  /* A new chat begun on something else is a different page, not the same
     one with new props: a starter pressed IN the empty new chat must mount
     the chat afresh, or the page keeps the empty chat's state and asks for
     the opening a second time (measured 2026-12-27). */
  const [openerTurn, setOpenerTurn] = useState(0);
  /* A reload gives a new chat its opening back (`lib/chat-opener.ts`). Asked once, when who they are is known. */
  const openerAsked = useRef(false), openerKept = useRef<object | null>(null), onNewChat = viewNavigation.view?.conversationId === 'new';
  if (!openerAsked.current && storageScope) {
    openerAsked.current = true;
    if (onNewChat && !chatOpener.current && !stillDays) chatOpener.current = openerKept.current = keptOpener<NonNullable<typeof chatOpener.current>>(storageScope, viewNavigation.href);
  }
  /** A principle they said no to is not brought. */
  const holdsStill = (row: ApiPrinciple) => row.state !== 'contested' && !isTheSameSentence(row.statement, noesNow.current);
  /** One from before the reload: they may have said no to it since, here or on another device. The server says the rest (`ConversationPanel`). */
  const openerStands = (opener: NonNullable<typeof chatOpener.current>): 'stands' | 'asking' | 'gone' => { const of = opener.selection?.source, row = of?.kind === 'principle' ? principles.find(one => one.id === of.id) : undefined;
    if (opener.ask && isTheSameSentence(opener.ask, noesNow.current)) return 'gone';
    return of?.kind !== 'principle' ? 'stands' : !principlesRead || phase !== 'ready' ? 'asking' : row && holdsStill(row) ? 'stands' : 'gone'; };
  useEffect(() => { if (storageScope) keepOpener(storageScope, viewNavigation.href, onNewChat && chatOpener.current?.id === null ? chatOpener.current : null); },
    [storageScope?.accountId, storageScope?.profileId, viewNavigation.href, onNewChat, openerTurn]);
  /** The lines a new chat was asked to pass over, this visit (`openNewChat`). */
  const passedOver = useRef(new Set<string>());
  const chatOn = useCallback((opener: { selection?:OpeningSelection;ask?: string; quote?: string; turn?: boolean; inspirationId?: string; sources?: ReadonlyArray<{ id: string; preview: string; photoId?: string | null; wordless?: boolean }>; whyOf?: Entry; asks?: readonly string[]; say?: string | null; another?: boolean; empty?: boolean; greets?: { line: MessageKey; talk?: string } }, principleId?: string) => {
    /* A save that is only a link is quoted by its title; what it is bound to is unchanged. */
    const about = opener.inspirationId ? inspirationsRef.current?.find(row => row.id === opener.inspirationId) : undefined;
    chatOpener.current = { ...opener, ...(about && opener.quote ? { quote: inspirationPreview(opener.quote, about.attachments) } : {}), selection:opener.selection??(opener.ask?{locale:localeRef.current,text:opener.ask}:undefined), id: null }; chatSwap.current = true;
    /* A line's question is asked for now, at the press, not when the page
       has opened (`lib/opening-ahead.ts`, 2026-12-27). */
    const scope = chatScopeRef.current;
    const from = opener.selection?.source;
    if (from && !from.question && !from.reaction && !from.hunch && scope && navigator.onLine !== false) askAhead(scope.profileId, opener.selection!);
    /* `say: null`: they pressed for more, and WAKA goes on. */
    else if (from && opener.say === null && scope && navigator.onLine !== false) askAhead(scope.profileId, opener.selection!, true);
    setOpenerTurn(turn => turn + 1);
    viewNavigationRef.current.write({ ...EMPTY_VIEW, wallId: atWallRef.current.kind === 'agent' ? atWallRef.current.id : null, conversationId: 'new', ...(principleId ? { principleId } : {}) });
  }, []);
  const talkAbout = useCallback(async (kept: { id: string; text: string }) => {
    const profileId = memoryScope?.profileId;
    if (!profileId || talking) return;
    setTalking(true); barDone('talk'); const since = sinceNow();
    try {
      const conversationId = crypto.randomUUID();
      /* E5: A CHAT STARTS FROM THE SAVE. A real save's id pins it as what
         the chat is about, so the chat shows it on top and the reply reads
         it first; the creature answers with the first question. */
      await createConversation(profileId, conversationId, undefined, undefined, {
        id: crypto.randomUUID(),
        content: kept.text,
        requestReply: true,
      }, undefined, kept.id || undefined);
      navigate(viewHref({ ...EMPTY_VIEW, wallId: profileId === storageScope?.profileId ? null : profileId, conversationId }));
    } catch {
      /* The keep itself already landed — this failed to open a room to talk
         about it in, which is a different and much smaller thing to say. */
      since.tell('talk', say('worldTalkFailed'));
    } finally {
      setTalking(false);
    }
  }, [navigate, say, memoryScope?.profileId, storageScope?.profileId, talking]);
  /** The save being spoken of: the newest under "Saved", else the one whose dot this is. */
  const visibleInspiration = charSay === say('worldBubbleKept') ? kept.newest : kept.lines.find(row => keptKey(row) === companionPrompt) ?? null;
  /* ═══ THE WORDS READ OFF WHAT WAS JUST KEPT (design E4, E3/E3′) ════════
     A screenshot's words are read by the server after the save, so the
     "Kept" bubble is the first place they can be shown: quoted under
     "Kept", or the question when it could not read them. Asked only while
     that bubble is up. */
  const keptImage = visibleInspiration?.attachments.find(item => item.type === 'image') ?? null;
  const keptImageId = keptImage?.id ?? null;
  /* Seeded from the save's own response (`enrichment.words`), so a read
     that was already settled is not asked for again. */
  const keptWords = useImageWords(savedUp ? keptImageId : null, keptImage?.words).words;
  /* ═══ IT REACTS TO WHAT YOU SAVED (founder, 2026-11-28: "when I save
     something this is so generic I think it should have like a reaction to
     what I saved and prompt me to chat about it") ═══
     "Saved" stands at once. The save itself asked the server for one line
     back about it (`save-reactions.ts`); the bubble looks for that line for
     three seconds and, when it lands, says it instead of "Saved". When none
     lands, or the line failed its checks, "Saved" stays: nothing generic
     stands in. It replaces the after-save question (2026-11-26), which was
     a survey ("What made X matter?") rather than a reaction. Only while
     that bubble is up.

     A SAVE WITH A PICTURE, A LINK OR A RECORDING (coordinator, 2026-11-28:
     most saves are screenshots), captioned or not, is answered once the
     server has read it, so the line sees it. The bubble stays "Saved" and
     keeps looking, gently slower, for up to fifteen seconds
     (`reactionLooks`), and says the reaction instead of the picture's raw
     words. The server says "pending" while a line may still come and
     "none" once none will; at "none" it stops at once and falls back to
     the words it read, as before. */
  /* ═══ THE EARLIER SAVE ITSELF, OR PLAINLY NOTHING LIKE IT (founder,
     2026-12-26) ═══ "the experience project right after someone saves is
     just like not providing immediate opportunities to follow up on that,
     find connections with other things that they saved throughout the week
     or in the past", and of the wait: "Light while it looks, but also if it
     found nothing, make clear what happened ... the light should make clear
     what its trying to do". So what follows "Saved" is ONE thing
     (`savedMoment`, lib/kept-bubble.ts): an earlier save of their own, shown
     as that save, with one line why when one stood. With nothing to say it
     is "Saved" and settles: "nothing like this yet, I'll tell you when something
     connects" was said of anything, and so of the worst thing somebody ever
     wrote, and no list of words can keep it from that (2026-12-29).
     The lights come on only once the server has earlier saves to look
     through, and the sentence says so. */
  const savedWord = say(visibleInspiration?.came ? 'worldSavedAfterWait' : 'worldBubbleKept');
  /** "Saved" is waiting for its line. Whether or not it is still up: a person
      who pressed on finds what it came to as one more dot. */
  const awaited = Boolean(kept.looking && kept.looking.beat === kept.newest?.beat);
  useEffect(() => {
    if (!charSay) return undefined;
    /* THEIR SAVE, OR THAT IT WAITS, STANDS UNTIL THEY PRESS (2026-12-30; `kept-bubble`): what goes by itself is a whisper. */
    if (overLine.current) return undefined;
    const id = window.setTimeout(() => setCharSay(""), LINE_STAY_MS);
    return () => window.clearTimeout(id);
  }, [charSay, keptSaves, setCharSay]);
  /* A new save may have its line land after the look gives up: once the
     bubble is free again, home asks for it, in this same visit. */
  useEffect(() => { if (kept.looking) lateAsked.current = false; }, [kept.looking?.beat]);
  /* The thought of the night, once there is certainly no top of mind and no guess. */
  useEffect(() => {
    if (!opensOnThought || !hunchAsked || thoughtOpened.current === nightOf) return;
    thoughtOpened.current = nightOf;
    /* they said no to it, or are somewhere else by now: home says what it says */
    if (charSayRef.current || promptChoiceRef.current.kind !== 'reading' || !keptStands.some(row => row.id === opensOnThought)) { setOvernight({ of: nightOf, id: null }); return; }
    promptChoiceRef.current = { scope: promptScope, kind: `kept:${opensOnThought}` };
    setPromptChoice(promptChoiceRef.current);
  }, [opensOnThought, hunchAsked, keptStands, promptScope]);
  /* IT STANDS (see `promptLines`): from here it is a line and not a whisper. */
  const newestStands = kept.newest && keptStands.includes(kept.newest) ? keptKey(kept.newest) : null;
  useEffect(() => {
    if (!newestStands || charSay !== say('worldBubbleKept')) return;
    stays.placed(); promptChoiceRef.current = { scope: promptScope, kind: newestStands };
    setPromptChoice(promptChoiceRef.current);
    setCharSay('');
  }, [newestStands, charSay, promptScope, say, setCharSay]);
  /* ═══ WHAT IS MADE FROM THE SAVE IS THE ANSWER TO IT (2026-12-30) ═══ A guess that rests on what
     they just saved comes by itself in place of "Saved", as the save's own line does: behind a press
     nobody told them about, the first minute ended at "Saved". One about earlier saves waits. The
     save's own line goes first, for as long as an earlier save is looked for (`KEPT_STAY_MS`). Not over
     words of pain, and not once they pressed on or began another note. */
  const savedStands = useRef({ of: '', at: 0, since: 0 }), standsOf = kept.newest ? `${kept.newest.beat}:${kept.newest.done}` : '';
  if (savedStands.current.of !== standsOf) savedStands.current = { of: standsOf, at: Date.now(), since: savedStands.current.of.split(':')[0] === standsOf.split(':')[0] ? savedStands.current.since : Date.now() };
  useEffect(() => { if (mouthOpen) savesAnswered.current = null; }, [mouthOpen]);
  const waitingGuess = nextGuess.current;
  useEffect(() => {
    const saves = savesAnswered.current, line = kept.newest;
    if (!saves || !line || charSay !== say('worldBubbleKept') || lead || stillDays || saveHolds || hunchStep || notQuite || mouthOpen || atWall.kind !== 'self') return undefined;
    if (line.quiet || isHard(line.own) || line.moment && line.moment.kind !== 'looking') return undefined;
    const heard = guessOf(waitingGuess, saves) ? waitingGuess : heardHunch, guess = guessOf(heard, saves);
    if (!guess || isTheSameSentence(guess.body, refusedWords)) return undefined;
    const { at, since } = savedStands.current;
    const timer = window.setTimeout(() => {
      if (savesAnswered.current !== saves || charSayRef.current !== say('worldBubbleKept') || dissolveTimer.current !== null) return;
      savesAnswered.current = null;
      if (heard === nextGuess.current) { nextGuess.current = null; setHunch(heard); }
      setGuessAnswers({ id: guess.id, presses: presses.current });
      stays.placed(); promptChoiceRef.current = { scope: promptScope, kind: 'reading' }; setPromptChoice(promptChoiceRef.current);
      setCharSay('');
    }, Math.max(0, line.done ? at + readFor(null) - Date.now() : since + KEPT_STAY_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [waitingGuess, heardHunch, kept.newest, charSay, keptSaves, lead, stillDays, saveHolds, hunchStep, notQuite, mouthOpen, atWall.kind, refusedWords, promptScope, say, setCharSay, stays]);
  /* COME BACK TO, WHAT IS SAID IS ASKED ABOUT AGAIN: a reader may have judged one of them since. */
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') kept.look(); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [kept.look]);
  const heardMoment = savedUp && !(visibleInspiration?.moment && broughtAgain(visibleInspiration.moment, refusedWords)) ? visibleInspiration?.moment ?? null : null;
  /* With no network nothing is being looked for, and it does not say so. */
  const keptMoment = (offline || networkGone) && heardMoment?.kind === 'looking' ? null : heardMoment;
  const keptHelp = keptMoment?.kind === 'help' ? keptMoment : null;
  /** The way to somebody, under what is said of a save: one row, from before it is in until they press on. */
  const saveHelp = savedUp ? keptHelp : (waitsSaid || saysIn) && helpWaits.current && atWall.kind === 'self' ? { now: helpWaits.current === 'now' } : null;
  /** The line is over once they leave home for the page, which still puts the emergency number first. */
  const [justDone, setJustDone] = useState(false);
  const toSomebody = () => viewNavigation.write({ ...EMPTY_VIEW, open: 'there' });
  const [thereStays, setThereStays] = useState(false), thereOpen = viewNavigation.view?.open === 'there';
  useEffect(() => { if (!thereOpen) setThereStays(false); }, [thereOpen]);
  useEffect(() => { overHere.stays = now => { setJustDone(now); setThereStays(true); viewNavigationRef.current.write({ ...EMPTY_VIEW, open: 'there' }, { replace: true }); }; return () => { overHere.stays = null; }; }, []);
  /** In what they typed; where home says already that it is here, or a save has the row, that is the one. A question they are writing in has it beside the field. */
  const typedWay = typedHelp !== null && !saysHere && !saveHelp && (!principleAsks || notGoneHelp !== null);
  const keptLink = keptMoment?.kind === 'link' ? keptMoment : null;
  /** The one line said in place of "Saved": why the two connect, or that
      there is nothing like it yet. An earlier save with no line
      why says that it came to mind: "Saved" over another save read as if
      that one had just been saved (2026-12-28). The one that was told it
      would be kept close says so, in the words that promise used. */
  /* ═══ WAKA HEARD (2026-12-29; `lib/own-words`) ═══ On a person's first three,
     before and unless anything better is said: "Saved" stood alone for nine
     seconds, and then asked for one more. Words of pain are never shown back, on
     any of them: that is "Saved" and nothing else. Which are, the lists know at once and
     the server a moment later (`quiet`), and then they go. */
  const hurts = useMemo(() => Boolean(savedUp && visibleInspiration && (visibleInspiration.quiet || isHard(visibleInspiration.own))), [savedUp, visibleInspiration?.id, visibleInspiration?.own, visibleInspiration?.quiet]);
  const theirWords = useMemo(() => savedUp && visibleInspiration && atWall.kind === 'self' ? { hard: hurts, words: ownWords(visibleInspiration.own) } : null, [savedUp, visibleInspiration?.id, visibleInspiration?.own, hurts, atWall.kind]);
  const nothingBetter = !keptMoment || keptMoment.kind === 'looking';
  const saysQuietly = Boolean(theirWords?.hard) && nothingBetter;
  const saysBack = theirWords && !saysHere && !theirWords.hard && nothingBetter && savedCount !== null && savedCount <= FIRST_FEW ? theirWords : null;
  const keptReaction = saysQuietly || saysBack ? null : keptLink?.why ?? (keptLink ? keptLink.again ? wroteThen(keptLink.save, locale) : comesToMind(keptLink.save, keptLink.kept, locale) : keptMoment?.kind === 'thought' ? keptMoment.line : null);
  /* ═══ ONE QUESTION, OR NONE (founder, 2026-12-06: "right after saving only
     if it is high quality question (dont ask if not high quality). also no
     penalization for not saving. once saved, that should end experience,
     but agent can after saving not just say 'saved' and a generic 'chat
     about it' but ask a follow up related to what i save") ═══════════════
     The server asks only when the save's readings genuinely diverge and the
     question passed `gateSaveReactionAsk`; otherwise there is none. Never
     beside an earlier save (one thing), so it stands under "Saved" alone. The readings are the foot row, one per
     line: one press keeps the pick as the save's reflection. Nothing is
     owed: the bubble passes as it always does, and an unanswered question
     costs nothing. `picked`: the press, so the row shows what was kept. */
  /** What they might ask next after WAKA's own line: the act, and the chat's first chips. */
  const keptAsks = keptMoment?.kind === 'thought' || keptMoment?.kind === 'link' && keptMoment.why ? keptMoment.asks : undefined;
  const besideOwn = useBeside(!offline && atWall.kind === 'self' ? storageScope?.profileId ?? null : null, keptLink && !keptLink.again ? visibleInspiration?.id ?? null : pairGame?.picked ? pairGame.pair.own.id : null, atNowView);
  const keptAsk = keptMoment?.kind === 'ask' && !stillDays ? keptMoment.ask : null;
  const [askPicked, setAskPicked] = useState<{ id: string; pick: number } | null>(null);
  const keptPick = askPicked && askPicked.id === visibleInspiration?.id ? askPicked.pick : null;
  const pickReading = (pick: number) => {
    const id = visibleInspiration?.id;
    if (!id || keptPick !== null) return;
    setAskPicked({ id, pick });
    void answerSaveReaction(id, pick, memoryScope?.profileId ? { profile: memoryScope.profileId } : {})
      /* Not kept: the row offers the readings again, nothing else is said. */
      .catch(() => setAskPicked(current => current?.id === id ? null : current));
  };
  /* EVERYTHING HOME SAYS CAN BE FELT, BY THE SAME PRESS (2026-12-30: "if something is not a top of
     mind, still label this ... and still let them react to it"). Not what asks (its answers are
     the press), nor their own words over a line, nor what somebody else sent. A line that was
     pressed on another day says so on whichever dot it comes back. */
  const canFeel = (row: Entry | null): Feelable | null => !row || row.old ? null : row.from === 'principle' ? { id: row.id, body: row.body, reaction: row.reaction, of: 'principle' }
    : { id: row.id, body: row.body, reaction: row.reaction, does: row.does, of: row.from === 'signal' ? 'pattern' : 'line' };
  const speaksFree = !(offeredShare && !standingAsAgent) && !mouthOpen && !turning && !reviewing;
  const keptFelt = savedUp && speaksFree && keptReaction && visibleInspiration ? keptMoment?.kind === 'thought' ? feltKept({ id: visibleInspiration.id, line: keptMoment.line, does: keptMoment.does })
    : keptLink ? feltKept({ id: visibleInspiration.id, line: keptLink.why, does: keptLink.does, save: keptLink.save }) : null : null;
  const feelable: Feelable | null = standingAsAgent || atWall.kind !== 'self' || stillDays || notQuite !== null || (readingPlaceFree && firstThinks || !savedUp && lineBehind && thoughtOver(lineBehind.body)) ? null
    : savedUp ? keptFelt : readingPlaceFree ? lead ? canFeel(leadSaid) : guessSaid ?? (lineBack ? feltKept({ id: lineBack.id, line: null, save: lineBack }) : null)
    : !bubbleFree ? null : lineBehind ? canFeel(lineBehind) : nearSaid ? { id: nearSaid.id, body: nearSaid.text, reaction: nearSaid.reaction, does: nearSaid.does, of: nearSaid.near }
    : companionPrompt === 'back' && plainBack ? feltKept({ id: plainBack.id, line: null, save: plainBack })
    : companionPrompt === 'principles' && todaysPrinciple ? { id: todaysPrinciple.id, body: todaysPrinciple.statement, of: 'principle' }
    : companionPrompt === 'months' && monthsAsked && !monthsAsked.closer ? { id: monthsAsked.id, body: monthsAsked.sentence, of: 'asked' }
    : companionPrompt === 'last-night' && lastNight ? { id: lastNight.id, body: lastNight.body, of: 'night' }
    : companionPrompt === 'pair' && pairGame?.picked ? feltKept({ id: pairGame.pair.own.id, line: pairGame.pair.pair.why }) : null;
  /** What it is thinking over, in the place of its line. */
  const behindThinks = lineBehind ? thoughtOver(lineBehind.body) : undefined;
  const thinksOver = (one: (typeof thinking)[number]) => <>
    <span className="waka-reading-old">{one.old}</span>
    <span className="jar-char-bubble-reading"><BreathWords text={say(one.slow ? 'worldReadingRethinkSlow' : 'worldReadingRethinking')} /></span>
  </>;
  const feltOf = (row: { body: string; reaction?: LineReaction | null }) => feltHere.of(row.body, row.reaction);
  const feltNow = feelable ? feltOf(feelable) : null;
  /* At the line itself it is said there, and is then told. */
  const toldHere = Boolean(feltGone && feltGone.body === feelable?.body && feltSays?.body === feltGone.body);
  useEffect(() => { if (toldHere) setFeltGone(null); }, [toldHere]);
  /* What this sentence does, and so what can be said back to it (founder, 2026-12-30: "the reactions should change depending on the thing"). */
  const answers = feelable ? answeredBy(feelable.body, feelable.of, feelable.does) : 'any';
  useReactionDay(!leadAway && atNowView ? feelable?.id ?? null : null, feltNow);
  const [underWaka, setUnderWaka] = useState<HTMLElement | null>(null);
  /* A no stands under their eyes until they leave, so it can be taken back; then it is not said again.
     One given on another day is not said at all, unless it is what they are looking at. */
  const feltNo = standingAsAgent ? '' : feltHere.noes.join('\u0000'), feltShown = useRef(new Set<string>());
  if (feelable) feltShown.current.add(feelable.body);
  useEffect(() => { if (leadAway) { setFeltSays(null); feltShown.current.clear(); }
    if (feltNo) for (const words of feltNo.split('\u0000')) if (!feltShown.current.has(words) && !refusedWords.includes(words)) refuseFelt(words, true); }, [leadAway, feltNo, refuseFelt, refusedWords]);
  /* A NO TO A PRINCIPLE OF THEIRS IS ACTED ON WHEN THEY HAVE LEFT IT, and not before: until then a press takes it back
     and nothing has happened. Left with the page closed, it is acted on the next time home is opened. */
  const principleLeft = useRef(new Set<string>()), principlesChanged = useRef(false), awayNow = useRef(leadAway); awayNow.current = leadAway;
  const undone = standingAsAgent || atWall.kind !== 'self' || unheard ? '' : principles.flatMap(row => { const at = row.state !== 'contested' && (leadAway || feelable?.body !== row.statement) ? feltHere.of(row.statement) : null;
    return at?.kind === 'no' ? [`${row.id} ${at.at}`] : []; }).join('|');
  useEffect(() => { for (const key of undone ? undone.split('|') : []) { if (principleLeft.current.has(key)) continue;
    principleLeft.current.add(key);
    const id = key.slice(0, key.indexOf(' ')), row = principlesNow.current.find(one => one.id === id);
    void feltHere.landed(row?.statement ?? '').then(() => leftPrinciple(id)).then(done => { if (!done) return; principlesChanged.current = true; if (awayNow.current) { principlesChanged.current = false; void reloadPrinciplesRef.current?.().catch(() => undefined); } },
      () => { principleLeft.current.delete(key); }); } }, [undone, feltHere]);
  useEffect(() => { if (leadAway && principlesChanged.current) { principlesChanged.current = false; void reloadPrinciplesRef.current?.().catch(() => undefined); } }, [leadAway]);
  const giveFeeling = (kind: LineReactionKind | null) => {
    /* What is on the screen now, and never while it is on its way out (`FeelFaces`). */
    if (!feelable || dissolveTimer.current !== null) return;
    setFeltGone(was => was?.body === feelable.body ? null : was); feltHere.give(feelable, kind, kind ? answers : undefined); const { body } = feelable;
    if (kind === 'no') { noGiven.current.add(body); noTaken.current.delete(body); }
    else if (noGiven.current.delete(body)) { noTaken.current.set(body, null);
      void feltHere.landed(body).then(() => { if (noTaken.current.get(body) === null) noTaken.current.set(body, Date.now());
        /* A guess that waits for their next press was heard while the No stood, and would come without this one. */
        if (nextGuess.current) pollHunch(null, 1); }); }
    setFeltSays(kind ? { body: feelable.body, key: saysOf(kind, feelable.of) ?? saidAs(kind, answers).says } : null);
    feel('light');
    if (kind) {
      pressFlareRef.current?.(); bodyAnswers(kind, answers);
    } else { /* taken back: it is itself again */ pressedFace.current = null; simApiRef.current?.feel(null); }
  };
  /** What it is doing, in the one sentence that says it is saved. */
  const keptLooking = keptMoment?.kind === 'looking' && !saysQuietly && !saysBack ? `${savedWord.replace(/[.]$/, '')}.\n${say(keptMoment.at === 'comparing' ? 'worldBubbleComparing' : keptMoment.at === 'reading' ? readingOf(visibleInspiration?.attachments ?? []) : 'savedThinking')}` : null;
  /* It looked, and nothing came: the bubble closes to "Saved", once and slowly. */
  const lookedFor = useRef<number | null>(null); if (keptLooking && visibleInspiration) lookedFor.current = visibleInspiration.beat;
  /* Its readings stand under WAKA (2026-12-30). MEASURED at 320x568 and 375x600: three rows of them reached into the
     bar. There WAKA steps up, as it does for a "why" asked beneath it, and stays so for as long as the question stands. */
  const asksBelow = Boolean(savedUp && keptAsk);
  useSpaceUnder(underWaka, agentAsks ? 0.95 : asksBelow && window.innerHeight < 650 ? 0.55 : 0, by => simApiRef.current?.stepAside(by !== null, by ?? 0));
  const settlesToSaved = savedUp && !saysBack && !saysQuietly && !keptMoment && visibleInspiration?.done === true && lookedFor.current === visibleInspiration.beat;
  /* IT CHEWS WHILE IT IS READ, from the moment it has it until the answer, and
     swallows when that comes (`SimApi.read`): the words under it may say so later.
     Never over words of pain: it takes none of them, and where that is heard only after it began, it ends quietly. */
  const chews = savedUp && awaited && !hurts && !saysHere && !offline && !networkGone;
  useEffect(() => { if (!hurts) return; giving.current?.(); simApiRef.current?.letGo(); }, [hurts, visibleInspiration?.beat]);
  useEffect(() => { simApiRef.current?.read(chews); return () => simApiRef.current?.read(false); }, [chews, keptSaves]);
  /* NOT SAVED IS NEVER EATEN: WAKA holds it out, back to them, for as long as
     home says so and offers it again. */
  const notSaved = !mouthOpen && (Boolean(refusedSave) || saveRetries(inspirationSave) || inspirationSave.phase === 'rejected' || inspirationSave.phase === 'invalid');
  const notSavedWords = notSaved ? inspirationSave.pending?.input.text ?? '' : '';
  useEffect(() => {
    /* nor are they held out on one, when they could not be saved: the bubble says that, with the way to send them again */
    if (!notSaved || isHard(notSavedWords) || helpIn(notSavedWords)) return;
    let stands = true;
    void bringHands().then(hands => { if (stands) simApiRef.current?.offer(hands.smallPaper(notSavedWords)); }).catch(() => undefined);
    return () => { stands = false; simApiRef.current?.offer(null); };
  }, [notSaved, notSavedWords, phase]);
  /** Opens the earlier save as the days card opens one: its own address
      (`?open=saves&note=`), so Back steps to the days and the browser's
      Back returns here. The press is counted. */
  const openLinked = (id: string) => {
    if (keptLink && visibleInspiration) void markLinkOpened(visibleInspiration.id, memoryScope?.profileId ? { profile: memoryScope.profileId } : {}).catch(() => { /* a count, never in the way */ });
    const nav = viewNavigationRef.current;
    carryToSave(id, () => nav.write({ ...(nav.view ?? EMPTY_VIEW), open: 'saves', line: null, note: id, compose: false, conversationId: null }));
  };
  /* ONCE SAID, NEVER AGAIN. What the bubble came to (an earlier save, or
     nothing like it yet) is marked on the server, so it is not said a second
     time on the next visit home, and counted by its outcome. */
  const saidReactions = useRef(new Map<string, string>());
  /* ONLY WHAT WAS IN FRONT OF THEM: home, with the window showing. A line that
     landed on a phone in a pocket waits for the day it is looked at. */
  const saidLine = charSay || !atNowView ? null : visibleInspiration?.done ? visibleInspiration
    /* Their top of mind says these very words, so it has no dot of its own: read there, it was said. */
    : lineReads && leadSaid ? keptStands.find(row => sameWords(momentSays(row.moment!), leadSaid.body)) ?? null : null;
  const saidId = saidLine?.id ?? null, saidMoment = saidLine?.moment ?? null;
  useEffect(() => {
    if (!saidId || !saidMoment) return undefined;
    const words = momentSays(saidMoment);
    /* After a beat: come back to on a later day, home goes to its first line, and this was not read in passing. */
    return whenInFront(SAID_MS, () => {
      seenKept(saidId, openingDay());
      /* That somebody was shown where to call is written down nowhere. */
      if (saidMoment.kind === 'help' || saidReactions.current.get(saidId) === words) return;
      saidReactions.current.set(saidId, words);
      void markReactionSaid(saidId, momentShown(saidMoment), memoryScope?.profileId ? { profile: memoryScope.profileId } : {}).catch(() => { saidReactions.current.delete(saidId); });
    });
  }, [saidId, saidMoment, memoryScope?.profileId, seenKept]);
  /* ═══ A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28) ═════
     A save's reaction can land after the bubble has gone (a slow read, a
     person who left at once). The next time they are home and the creature
     is free, the newest such line is the dot after the first (2026-12-29), said
     ONCE when it is pressed. It waits while something is being answered (a
     hunch or a reading being corrected, a review, a note open) and, like
     every line said over the bubble, it passes: the hunch, the review
     question or the reading stand again after it. Asked once per visit. */
  /* Asked this visit: set only once an answer was used (a line said, or
     none waiting), so a check cut short by something else taking the
     bubble is asked again while the visit lasts. */
  const lateAsked = useRef(false);
  const lateFree = !saysHere && !stillHeld && atNowView && atWall.kind === 'self' && !standingAsAgent && !offline && Boolean(storageScope && memoryScope?.profileId === storageScope.profileId)
    && !charSay && !kept.looking && !keptStands.some(row => !row.before) && !mouthOpen && !turning && !reviewing && !hunchStep && !notQuite && !thinking.length;
  useEffect(() => { if (!atNowView) lateAsked.current = false; }, [atNowView]);
  /* A PHONE LEAVES HOME OPEN OVERNIGHT, and coming back on a later day is a new
     visit (2026-12-28): what was said last night has been said, and home asks
     again what it may open on. Only home itself: a page left open is kept. */
  useEffect(() => {
    const onShown = () => {
      const day = openingDay();
      if (document.visibilityState === 'hidden' || !opensAnotherDay(homeDay, lastPress.current) || !atNowView || leadAway || mouthOpen || reviewing) return;
      setHomeDay(dayHere.current = day);
      lateAsked.current = false;
      /* The day opens on their top of mind (founder, 2026-12-29). A line nobody has
         seen yet is kept, as the next dot, and nothing else is asked for. */
      if (overLine.current) setCharSayNow('');
      passKeptDay(day); calmPassed.current = null; stays.anew(); openAnewRef.current();
      promptChoiceRef.current = { scope: promptScopeRef.current, kind: 'reading' }; setPromptChoice(promptChoiceRef.current);
    };
    document.addEventListener('visibilitychange', onShown);
    return () => document.removeEventListener('visibilitychange', onShown);
  }, [homeDay, atNowView, leadAway, mouthOpen, reviewing, passKeptDay, stays]);
  useEffect(() => {
    if (!lateFree || lateAsked.current || !memoryScope) return undefined;
    let live = true;
    const owner = `${memoryScope.accountId}:${memoryScope.profileId}`;
    void fetchUnsaidReaction({ profile: memoryScope.profileId, today: new Date(new Date().setHours(0, 0, 0, 0)).toISOString() }).then(late => {
      if (!live) return;
      lateAsked.current = true;
      const moment = late && savedMoment({ phase: 'ready', link: late.link, thought: late.thought, asks: late.asks, ask: late.ask, does: late.does });
      /* Its report may still be on its way: what was just read is not said again. */
      setOvernight({ of: nightOf, id: late?.before && moment && saidReactions.current.get(late.inspirationId) !== momentSays(moment) ? late.inspirationId : null });
      if (!late || !moment || saidReactions.current.get(late.inspirationId) === momentSays(moment)) return;
      /* OPENING HOME IS ALWAYS THE FIRST LINE (founder, 2026-12-29), the same day or
         a later one: only a save made in front of them brings its sentence on screen.
         This is the next dot, and is not said until it is shown. */
      keptRef.current.put({ owner, id: late.inspirationId, text: late.text, own: late.text, attachments: [], late: true, moment, done: true });
    }).catch(() => { if (live) setOvernight({ of: nightOf, id: null }); /* nothing to say; the next visit asks again */ });
    return () => { live = false; };
  }, [lateFree, homeDay, memoryScope?.accountId, memoryScope?.profileId]);
  /** What a chat about the save opens with: the note, and the words read. */
  const keptSubject = (kept: { id: string; text: string }) => {
    const read = keptWords?.status === 'ready' && kept.id === visibleInspiration?.id ? keptWords.text?.trim() : '';
    return { id: kept.id, text: [kept.text.trim(), read ? `“${read}”` : ''].filter(Boolean).join('\n\n') };
  };

  useEffect(() => {
    setReflectOpen(false);
  }, [panelId]);

  /**
   * SAYING SO — the one thing a person could not do to a machine's claim.
   *
   * A pattern is the server's reading of you, and until now the sky offered no
   * way to answer it. Two registers, and the difference is ownership rather
   * than politeness:
   *
   *   YOUR OWN WALL — it is your pattern, about you, resting on your memories.
   *   You may agree, half-agree, or throw it out. Deleting is real deletion
   *   (`DELETE /signals/:id`); the memories underneath are untouched, because
   *   a pattern is a reading and losing a reading is not losing what it read.
   *
   *   A SHARED WALL — the statement belongs to whoever shared it, and one
   *   member deleting it would be editing someone else's mind. So the only
   *   acts are the three verdicts, and a room's board changes by proposal and
   *   affirmation instead. Founder ruling, and the canon's privacy line agrees.
   *
   * Agreement is recorded too, not only dissent: a pattern that only ever
   * hears from the people it got wrong is a pattern the server learns nothing
   * from.
   *
   * AND SINCE 2026-10-10 IT CARRIES THE ONE PLACE A PERSON TYPES.
   * Founder's workflow design: *"Typing happens in one place only: when you
   * correct."* So `correctionText` rides the same POST as the verdict it
   * belongs to rather than becoming a second act with a second store —
   * `feedback.correction_text` has been on the row since the route was
   * written, and `top-of-mind-synthesis.ts` already reads it back into the
   * generation payload beside the statement it corrects. Nothing new was
   * invented to hold these words; what was missing was a way to say them.
   *
   * IT RETURNS WHAT HAPPENED, which the three cheap answers never needed.
   * A verdict that does not land rolls its own light back and that is enough
   * — the row is still there to press again. A CORRECTION cannot be handled
   * that way: the words are the person's, they are not on screen anywhere
   * else, and losing them silently is the one failure this product refuses.
   * `null` means nothing was sent (offline); the promise resolves false when
   * the server refused it, and the caller keeps the words and says so.
   */
  const statementOfRef = useRef<(id: string) => string | undefined>(() => undefined);
  statementOfRef.current = id => (claimsWaiting.find(row => row.id === id) ?? notes?.flatMap(row => row.citedSignals).find(row => row.id === id))?.statement ?? signals?.find(row => row.id === id)?.statement;
  const sayVerdict = useCallback(
    (
      id: string,
      value: "true" | "partly" | "not_true",
      targetId?: string,
      contested?: boolean,
      targetRevision?: string,
      correctionText?: string,
    ): Promise<boolean> | null => {
      if (offlineRef.current) return null;
      const queueAtSend=queueLoadRef.current;
      const answeringProfile=answeringAsRef.current, since = sinceNow();
      setVerdicts((prev) => new Map(prev).set(id, value));
      const words = answeringProfile ? undefined : statementOfRef.current(targetId ?? id);
      if (words) refuseHere(words, value === 'not_true');
      /* the receipt: what this answer taught the loop, said where the act
         happened, worded only as strongly as its enforcing test allows —
         goals/the-legible-loop.md Phase 2 */
      /* `RECEIPTS.verdictGroup` — "the room reads who stands where" — was
         what a `targetId` meant: an answer on a room's SHARED statement
         rather than on one of your own patterns. Rooms are gone (founder,
         2026-10-12: "방 없애") and so is that receipt; a `targetId` now only
         ever names a statement of your own reached through the provenance
         room, which is the same act as answering it in place. */
      const receipt = value === "not_true"
          ? say(RECEIPTS.verdictNo.messageKey)
          : say(RECEIPTS.verdictKept.messageKey);
      /* Filed by whoever is standing here. A claim read from an agent's wall
         is about the agent, and a verdict on it under your own profile is a
         verdict about a signal you do not own — which the server refuses, as
         it should. */
      return createFeedback({ targetType: "signal", targetId: targetId ?? id, value,
        ...(correctionText ? { correctionText } : {}),
        ...(targetRevision ? { targetRevision } : {}),
        ...(answeringAsRef.current ? { profile: answeringAsRef.current } : {}) })
        .then(() => {
          if (!readingMountedRef.current) return true;
          setVerdictReceipt({ id, text: receipt });
          window.setTimeout(() => setVerdictReceipt((r) => (r?.id === id ? null : r)), 7000);
          /* AN ARBITRATION JUST HAPPENED. A verdict on a contested ground
             resolves its pair on the server (lib/contested-pairs.ts), and
             the pair has TWO sides — only the server knows the other one,
             so the settled light is fetched, not guessed. `partly` resolves
             nothing and the refetch honestly brings the waver back. */
          if (value === 'not_true' && !answeringProfile) { if (since.here()) readingOwnMoveAtRef.current = Date.now(); readingNeedsLatestRef.current = true; verifyReadingRef.current(false); return true; }
          if (!contested) return true;
          loadPersonalReading()
            .then((tom) => absorbBoard(tom))
            .catch(() => undefined);
          return true;
        })
        .catch(async (error) => {
        /* it did not land, and the row should not claim it did */
        if (words) refuseHere(words, false);
        setVerdicts((prev) => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
        if ((error as { code?: string })?.code === 'feedback_target_changed') {
          verifyReadingRef.current(false);
          // The rejected verdict is never applied to new wording. Refresh
          // only this sitting's existing IDs; do not refill its five slots.
          try {
            const {claims}=await listClaims({limit:REVIEW_CARD_LIMIT,...(answeringProfile?{profile:answeringProfile}:{})});
            if(queueAtSend===queueLoadRef.current&&!standingAsAgentRef.current){
              setClaimQueue(queue=>queue.flatMap(row=>{
                const current=claims.find(fresh=>fresh.id===row.id);
                return current?[current]:[];
              }));
            }
          } catch { /* Keep the unanswered card when its current version cannot be read. */ }
        }
        return false;
      });
    },
    [],
  );

  /**
   * KEEPING A CANDIDATE IS AN ORDINARY SAVE, THEN A LINK.
   *
   * The words go through `createInspiration` like anything typed into the
   * box — with the candidate's id as the save request id, so a retried keep
   * finds the first save instead of making a second — and only then is the
   * basket told which save it became. It arrives in the world the way a
   * fresh save does. If either step fails, the candidate comes back to the
   * front of the queue and the creature says so; nothing is lost.
   */
  /* A save made for a candidate whose link to the basket has not landed yet. */
  const keptSavesRef = useRef(new Map<string, { made: Awaited<ReturnType<typeof createInspiration>>; savedAs: string }>());
  const keepCandidate = useCallback(async (candidate: ApiHarvestCandidate, words: string, requeue = true): Promise<ApiInspiration | null> => {
    const profile = storageScope?.profileId, since = sinceNow(); barDone('keep');
    if (!profile || offlineRef.current) {
      /* Nothing was sent, so the card comes back rather than vanishing. */
      if (requeue) {
        if (harvestLeavingRef.current.has(candidate.id)) harvestReturnRef.current.add(candidate.id);
        else setHarvestQueue((queue) => [candidate, ...queue.filter((row) => row.id !== candidate.id)]);
        setCharSay(say('worldHarvestKeepFailed'));
      }
      return null;
    }
    try {
      /* ONE SAVE PER CANDIDATE, WHATEVER FAILS. The request id is known
         before anything is sent — the candidate's own for its own words, one
         derived from the candidate and the words for corrected ones
         (`candidateSaveRequestId`) — so a lost response retried is the same
         save. And once a save exists it is remembered: if the link failed
         and the words are then corrected, that same save takes the new
         words rather than a second save being made beside it. */
      const known = keptSavesRef.current.get(candidate.id);
      const made = !known
        ? await createInspiration({ text: words }, { requestId: await candidateSaveRequestId(candidate, words), profile })
        : known.made.text === words ? known.made : await updateInspiration(known.made.id, { text: words });
      /* `savedAs` is the words the save was MADE with, which its request id
         was derived from; the keep sends them when the save says something
         else now, so the server can still tell whose save it is. */
      const savedAs = known?.savedAs ?? words;
      keptSavesRef.current.set(candidate.id, { made, savedAs });
      /* The archive changed: a page still arriving must not overwrite it. */
      sourceListMutationRef.current += 1;
      if (readingMountedRef.current) {
        const detail = toInspirationDetail(made);
        detailsRef.current.set(made.id, detail);
        if (!inspirationsRef.current?.some((item) => item.id === made.id)) {
          birthInspiration(made.id, detail.preview, Date.parse(made.createdAt), made.id, false, made.text);
        }
        setInspirations((previous) => previous?.some((item) => item.id === made.id) ? previous : [...(previous ?? []), detail]);
        if (made.processing) sourceProcessing.track(made.id, made.processing);
      }
      try {
        if (savedAs !== made.text) await keepHarvest(candidate.id, made.id, savedAs);
        else await keepHarvest(candidate.id, made.id);
      } catch (err) {
        /* Decided elsewhere (another tab, or it lapsed): the save stands and
           is already in the world, so this keep is finished — retrying would
           only meet the same refusal. */
        if (!(err instanceof ApiError && err.status === 409 && err.code === 'harvest_decided')) throw err;
      }
      keptSavesRef.current.delete(candidate.id);
      return made;
    } catch {
      if (!readingMountedRef.current) return null;
      if (requeue) {
        if (harvestLeavingRef.current.has(candidate.id)) harvestReturnRef.current.add(candidate.id);
        else setHarvestQueue((queue) => [candidate, ...queue.filter((row) => row.id !== candidate.id)]);
        since.tell('keep', say('worldHarvestKeepFailed'));
      }
      return null;
    }
  }, [storageScope?.profileId, say]);
  /** One picked from their day and kept is a save of theirs: home answers it before anything older (`lib/save-first`). */
  const pickKept = (made: ApiInspiration, since: SincePress, at: number) => {
    if (!memoryScope || !readingMountedRef.current) return;
    const detail = toInspirationDetail(made), nothingIsRead = !somethingIsRead.current() || charSayRef.current === waitLineRef.current() && !(storageScope && weekOutboxWaiting(storageScope));
    const line = { owner: `${memoryScope.accountId}:${memoryScope.profileId}`, id: made.id, text: detail.preview, own: made.text, attachments: detail.attachments };
    /* They pressed on while it was kept: it is one more dot behind what they read. That it is being kept is nothing read. */
    if (!since.here() && !nothingIsRead) { keptRef.current.join(line); return; }
    /* One they saved after it was in sooner, and has the place, with what WAKA thinks of it: this one is behind that, and still owed its answer. */
    const newest = keptRef.current.newest;
    if (newest && !newest.late && (newest.savedAt ?? 0) > at) { keptRef.current.join({ ...line, owed: true }); return; }
    savedHere.current(); savesAnswered.current = new Set([made.id]); since.say(say('worldBubbleKept'), nothingIsRead);
    keptRef.current.put(line); setKeptSaves(n => n + 1);
  };
  const pickGoes = useRef<{ made: Promise<ApiInspiration | null>; since: SincePress; at: number } | null>(null);
  /* Why not is asked on a page over home: once danger is said nothing is over the way to somebody. What they had typed is on the device (`HarvestReasons`). */
  useEffect(() => { if (saysHere && reviewing) leaveReview(); }, [saysHere, reviewing, leaveReview]);
  /* They said it on that page, and it closed: no next card is asked over the way to somebody (2026-12-31). */
  const whyWas = useRef(false);
  useEffect(() => { if (whyWas.current && !harvestWhy && typedHelp) leaveReview(); whyWas.current = harvestWhy !== null; }, [harvestWhy, typedHelp, leaveReview]);
  /** On their way: with the page closed meanwhile, the bar does not say yet that they did not go, nor open them to be sent twice. */
  const [whyGoing, setWhyGoing] = useState<readonly string[]>([]), whyGoes = (id: string, goes: boolean) => setWhyGoing(was => goes ? [...was, id] : was.filter(one => one !== id));
  /** The page they are still on says it did not go; closed, the bar does. */
  const whyNotHad = (id: string) => setHarvestWhy(open => open?.candidate.id === id ? { ...open, busy: false, failed: true } : open), whyAnswered = (id: string) => setHarvestWhy(open => open?.candidate.id === id ? null : open);

  /** Letting a candidate go, with or without a reason. The words are deleted
      on the server in the same write. On failure the question stays open
      with the reason it did not land beside it. */
  const letCandidateGo = async (candidate: ApiHarvestCandidate, reason?: HarvestReason, note?: string) => {
    setHarvestWhy({ candidate, busy: true, failed: false }); whyGoes(candidate.id, true); if (note) hearTyped(note);
    try { await declineHarvest(candidate.id, reason, note); whyAnswered(candidate.id); return true; }
    catch { whyNotHad(candidate.id); return false; }
    finally { whyGoes(candidate.id, false); }
  };

  /** The verdict's receipt, shown briefly under the answered statement. */
  const [verdictReceipt, setVerdictReceipt] = useState<{ id: string; text: string } | null>(
    null,
  );

  /** Let a pattern of your own go. Nothing is deleted: the row, the memories
      under it and its vector all stay on the server — the vector as the
      anchor the ground refuses by. Like the poster's own set-aside, the
      sentence HOLDS ITS PLACE here, carrying the receipt and the way back;
      it sinks to the retired layer on the next arrival, not out from under
      the person mid-thought. */
  /** The letting-go undone: the refusals stop, the pattern stands back up
      wherever its evidence puts it. */
  /** Which memory has been asked about, and how far the asking has got. */
  /**
   * DELETING, AND THE FOUR THINGS THAT CAN BE TRUE OF IT.
   *
   * `failed` is separate from `asking` and the separation is the whole point.
   * They were one state for a while: the request's catch put the flow back to
   * `asking`, which was harmless while asking meant "are you sure" — and
   * became a lie the moment asking meant "a signal stands on this memory".
   * A dropped request would then explain, in confident detail, a consequence
   * that had nothing to do with what went wrong. A surface may not borrow a
   * sentence about one thing to report another.
   */
  const [forget, setForget] = useState<{
    id: string | null;
    step: "rest" | "asking";
  }>({
    id: null,
    step: "rest",
  });
  /* `unpublishAsk` AND `publishAsk` ARE GONE with the Private/Public pair —
     see the tombstone at the pair's own site. Both were per-card state and
     both were reset on every change of card, which is the one line that
     survives: opening a different memory must not inherit the last one's
     half-answered question. */
  useEffect(() => {
    setForget({ id: null, step: "rest" });
  }, [panelId]);

  /* ============================ ROOMS ============================
     WHERE YOUR PATTERNS AND OTHER PEOPLE'S MEET.

     The canon draws the line and the whole feature follows from it: what is
     on a wall is a STATEMENT — since 2026-08-24 one the room GREW from its
     members' pooled public memories (two voices or more under each), no
     longer one a member shared in. What crosses the boundary is still never
     a raw memory: the wall serves sentences and contributor names, and the
     evidence text stays home. The act that reaches a room is the mouth's
     "going to your rooms" switch, at the memory.
  */

  /**
   * THE STAR'S OTHER HALF — handing a sentence back.
   *
   * A starred line is one the person wrote; pressing its star offers the one
   * verb the lock was missing: hand it back to WAKA. Nothing is rewritten at
   * that moment — the words stand until the next reading, which may then
   * treat them like any of its own. The server answers with the row as it
   * now is, and the sky/poster re-light from state rather than from hope.
   */
  const [entrusting, setEntrusting] = useState<string | null>(null);
  const entrustLead = useCallback((entryId: string) => {
    const finish = beginReadingMutation();
    releaseTopOfMindEntry(entryId)
      .then((updated) => {
        setNotes((prev) =>
          prev
            ? prev.map((n) => (n.id === entryId ? { ...n, locked: Boolean(updated.locked) } : n))
            : prev,
        );
        setEntrusting(null);
      })
      .catch(() => setEntrusting(null)).finally(finish);
  }, []);

  /**
   * THE SAME ACT, ON THE OTHER NOUN.
   *
   * Rewriting a signal LOCKS its words against regeneration — that is what
   * `PATCH /signals/:id` does and what its own doc comment says. The world
   * gained `say it in my words` on a ground this session and did not gain the
   * way back, so a person could freeze a sentence and never unfreeze it. The
   * board entry one surface away has had both halves all along (`Hand it
   * back`), which is exactly why this was worth finding: the pattern was
   * already right next door and the new verb was written without it.
   *
   * Found by censusing every verb in the world against the noun it sits on,
   * after the founder asked whether some of the flat wall was better deleted
   * than migrated. The answer that census keeps giving is that the question is
   * never migrate-or-delete — it is whether the verb has the shape the noun
   * needs, and half a pair is the wrong shape.
   */
  const [releasingGround, setReleasingGround] = useState<string | null>(null);
  const releaseGround = useCallback((signalId: string) => {
    releaseSignal(signalId)
      .then(() => {
        setNotes((prev) =>
          prev
            ? prev.map((n) => ({
                ...n,
                citedSignals: n.citedSignals.map((c) =>
                  c.id === signalId ? { ...c, locked: false } : c,
                ),
              }))
            : prev,
        );
        setReleasingGround(null);
      })
      .catch(() => setReleasingGround(null));
  }, []);

  /* ═══ WHO IS IN HERE, WHETHER IT IS A ROOM OF MACHINES, AND THE PANEL ══
     Founder, 2026-10-12: "방 없애" — remove rooms.

     `groupForm` and `submitGroup` were already a tombstone here: the
     make-or-join sheet they drove was never opened by anything, so that
     state could only be set from inside itself, and `createGroup` went with
     it. `machineGroups` and `machineGroupsRef` go now, and they are worth a
     sentence because of what they fixed: a room wore the HUMAN body and
     moved on the human's continuous clock no matter who was in it, so "Our
     agents", a room of five agents, was indistinguishable from a room of
     five people — the whole grammar this world had learned (a machine hand,
     quantized position, a stepped tick, pixelated memories) stopped at the
     room's door. The rule was that YOU do not count toward the answer, since
     you are in every room you can see; what decided a room's character was
     who ELSE was standing in it. `groupPanel` goes with the panel it opened.

     `setMembersRef` stayed as a setter nothing called, for the same
     simulation-owns-it reason as `membersRef`; both went on 2026-10-15 when
     the loop stopped declaring them. */


  /* `rereadGroupBoard` AND `groupReading` ARE GONE. `POST
     /groups/:id/top-of-mind/refresh` was the last verb on the flat surface
     with no way in from the world, and this was the way in: one block of its
     own, deliberately NOT the self wall's toolbar opened up to rooms,
     because those other verbs — hold this one up, say it in my words, not
     this — act on a self entry's id and its pinned/locked facts, and a
     room's entries were a different row with a different shape. One verb
     that works beat four that look right. The route is gone with rooms
     (founder, 2026-10-12: "방 없애"); `Read it again` on your own wall is
     untouched, which is where it started. */

  /* ── THE FIVE ACTS ON A PRINCIPLE ──────────────────────────────────────
     Each reloads from the server rather than patching state by hand: rank is
     decided there (declaring re-ranks, disputing can change a state), and a
     list this short is not worth a reconciliation that can disagree with it. */
  const principlesAsking = useRef<{ profileId: string | undefined; at: number; rows: Promise<ApiPrinciple[]> } | null>(null);
  const reloadPrinciples = useCallback(async () => {
    const profileId = memoryScopeRef.current?.profileId;
    const asked = fetchPrinciples(profileId ? { profile: profileId, proposed: true } : { proposed: true });
    principlesAsking.current = { profileId, at: Date.now(), rows: asked };
    const rows = await asked;
    if (memoryScopeRef.current?.profileId === profileId) setPrincipleMemory({ profileId, rows, read: true });
  }, []);
  reloadPrinciplesRef.current = reloadPrinciples;
  /* OPENING HOME IS A NEW VISIT for "Is this you?" (`lib/principle-question.ts`):
     the app loading, or coming back to it from the background, when what is
     asked is read again so a sentence written meanwhile can be asked. */
  useEffect(() => {
    principleVisitOpened();
    const onShown = () => {
      if (document.hidden) return;
      principleVisitOpened();
      if (memoryScopeRef.current && !offlineRef.current) void reloadPrinciples().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onShown);
    return () => document.removeEventListener('visibilitychange', onShown);
  }, [reloadPrinciples]);
  /* HOME READS THE PRINCIPLES ONCE PER PROFILE: the sky marks the orbs a
     principle stands on from them. */
  const principlesAsked = useRef<string | null>(null);
  useEffect(() => {
    if (!memoryProfileId || offline || principlesRead || principlesAsked.current === memoryProfileId) return;
    principlesAsked.current = memoryProfileId;
    void reloadPrinciples().catch(() => { principlesAsked.current = null; });
  }, [memoryProfileId, offline, principlesRead, reloadPrinciples]);

  /**
   * CORRECTING ONE — the only writing act left on this band.
   *
   * WHAT STOOD BESIDE IT, AND WHY IT IS GONE. Founder, 2026-09-08: "You
   * cannot declare your own values. This can only be generated. So remove
   * this option." A second path here took a draft with no id, posted it to
   * `POST /principles`, and reported which way the server routed it — what
   * qualified came back a principle, what read as a goal was kept as an
   * inspiration instead. That path was added on 2026-09-01 so that a person
   * with no values could give their word first, and it is the same hand that
   * has now withdrawn it: layer four is EARNED from what you keep, so a
   * sentence a person can type straight into it is a sentence no evidence
   * ever had to support. The route still answers on the server; nothing in
   * the product calls it, and retiring the endpoint is its own decision.
   */
  /* AN ACT THE NETWORK ATE GOES BY ITSELF, AND ONE THAT LANDED HAS LANDED
     (2026-12-29). The list read after each act was part of it, so a save that
     arrived was called a failure when only that read had failed, and pressing
     again was refused for having arrived. The read goes again on its own. */
  const [principlesStale, setPrinciplesStale] = useState(false);
  const rereadPrinciples = useCallback(() => reloadPrinciples().then(() => setPrinciplesStale(false), () => setPrinciplesStale(true)), [reloadPrinciples]);
  useAgainByItself(principlesStale, rereadPrinciples);
  /* ONE FOR EACH PRINCIPLE (2026-12-29): an act on another took this one's place, and it never went. */
  const principleGoes = usePressesGo(), principleWaits = useRef(new Set<string>());
  /* SAID WHERE IT WAS PRESSED. A principle's page has no creature on it, so
     what went wrong with an act there was said in a bubble nobody could see. */
  const [pSays, setPSays] = useState<Readonly<Record<string, string>>>({});
  const principleWay = (id: string) => pHelp[id] ? <HelpHere help={pHelp[id]!} locale={locale} /> : null;
  const sayOfPrinciple = (id: string, words = '') => setPSays(was => ({ ...was, [id]: words }));
  /** They went on to something else about this one: what they pressed before is not theirs any more. */
  const forgetPrinciplePress = (id: string) => { principleGoes.forget(id); principleWaits.current.delete(id); sayOfPrinciple(id); };
  const actOnPrinciple = useCallback((id: string, work: () => Promise<unknown>, refused: string, wrote = false) => {
    setPBusy(true); sayOfPrinciple(id); barDone(`principle:${id}`);
    const since = sinceNow();
    void principleGoes.go(id, async () => {
      try { await work(); }
      catch (err) {
        const moved = (err as { status?: number })?.status === 409;
        if (moved) void rereadPrinciples();
        if (mayGoYet(err)) principleWaits.current.add(id); else principleWaits.current.delete(id);
        const words = mayGoYet(err) ? say('worldSendsWhileOpen') : moved ? say('worldPrincipleChangedElsewhere') : wrote && (err as { status?: number })?.status === 400 ? say('worldPrincipleTooLong') : whyFailed(err, refused);
        sayOfPrinciple(id, words); if (mayGoYet(err)) since.say(words); else since.tell(`principle:${id}`, words);
        throw err;
      }
      sayOfPrinciple(id); barDone(`principle:${id}`);
      if (principleWaits.current.delete(id)) since.say('');
      await rereadPrinciples();
    }).finally(() => setPBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rereadPrinciples, whyFailed]);

  const savePrinciple = useCallback(() => {
    const draft = pDraft;
    if (!draft || pBusy) return;
    const text = draft.text.trim();
    if (text === "") return;
    const before = principles.find(row => row.id === draft.id);
    const over = draft.over.trim();
    hearPrinciple(draft.id, text, over); hearTyped(text, over);
    /* Sent when they typed one, and as null when they emptied their own. */
    const theirs = over ? { chosenOver: over } : before?.chosenOverByOwner ? { chosenOver: null } : {};
    actOnPrinciple(draft.id, async () => {
      const now = await updatePrinciple(draft.id, text, memoryScope ? { profile: memoryScope.profileId, expectedStatementRevision: before?.statementRevision, ...theirs }
        : 'chosenOver' in theirs ? theirs : undefined);
      keepTyped(storageScope, `principle:${draft.id}`, null); setPDraft(null);
      /* Their words stand at once, even where the list cannot be read yet. */
      if (now?.id === draft.id) setPrincipleMemory(memory => ({ ...memory, rows: memory.rows.map(row => row.id === now.id ? { ...row, statement: now.statement, statementRevision: now.statementRevision, locked: now.locked } : row) }));
    }, say("worldNotSaved"), true);
  }, [pDraft, pBusy, actOnPrinciple, memoryScope, principles, storageScope, hearTyped]);

  const disputeThisPrinciple = useCallback(
    (id: string, disputeId?: string, targetRevision?: string) => {
      if (pBusy) return;
      actOnPrinciple(id, () => disputeId ? undoPrincipleDispute(id, disputeId, memoryScopeRef.current?.profileId) : disputePrinciple(id, targetRevision, memoryScopeRef.current?.profileId),
        say("worldDisputeNotRecorded"));
    },
    [pBusy, actOnPrinciple],
  );

  const removePrinciple = useCallback(
    (id: string) => {
      if (pBusy) return;
      actOnPrinciple(id, async () => {
        /* Gone already, by a try whose answer was lost: it is what they asked for. */
        await deletePrinciple(id, memoryScopeRef.current?.profileId).catch((err: unknown) => { if ((err as { status?: number })?.status !== 404) throw err; });
        setPrincipleMemory(memory => ({ ...memory, rows: memory.rows.filter(row => row.id !== id) }));
        setPGoing(null);
        const nav = viewNavigationRef.current;
        if (nav.view?.principleId === id) nav.write({ ...EMPTY_VIEW, wallId: nav.view?.wallId ?? null, open: 'principles' }, { replace: true });
      }, say("worldPrincipleStillHere"));
    },
    [pBusy, actOnPrinciple],
  );

  /* MOVED PAST THE CARD BESIDE IT, NOT DRAGGED. Rank IS the ordering — "states render,
     numerals never" — so the act is `above the one before it`, and the whole
     order is sent because that is what the route takes and what makes it
     stick against the next generation. */
  const movePrinciple = useCallback(
    (id: string, past: string) => {
      if (pBusy) return;
      const order = [...principles].sort((a, b) => a.rank - b.rank).map((x) => x.id);
      const at = order.indexOf(id), to = order.indexOf(past);
      if (at < 0 || to < 0) return;
      order.splice(to, 0, ...order.splice(at, 1));
      actOnPrinciple(id, () => reorderPrinciples(order, memoryScopeRef.current?.profileId)
        /* The order's answer is the plain list: what a page leads on with is the person's own read's, and stays. */
        .then(rows => acceptPrinciples(rows.map(row => { const was = principles.find(one => one.id === row.id && one.statement === row.statement); return { ...row, asks: was?.asks, chatId: was?.chatId }; }))), say("worldOrderNotSaved"));
    },
    [pBusy, principles, actOnPrinciple, acceptPrinciples],
  );

  /* ═══ THE AGENT-KEY EFFECTS AND VERBS ARE GONE — THEY COULD NOT FIRE ══
     Two effects and two callbacks stood here and every one of them was
     gated on `settingsFor`, which was permanently `null` (see the tombstone
     where `SpaceSettings` used to mount for the proof). The fetch that
     filled the key list never ran; the effect that forgot the minted secret
     on close never ran; `issueKey` and `revokeKey` had one call site each
     and it was inside the panel that could not mount.

     MINTING HAD ALREADY STOPPED two commits before this one, on the same
     proof — "stop minting a key nobody can hold, see or revoke" — so what
     these administered was a credential nothing creates. The routes stand:
     `POST`, `GET` and `DELETE /agent-keys`, and `lib/middleware.ts` still
     accepts the keys that exist. The day an agent is reachable from outside
     again, the listing comes back WITH the minting and WITH a revoke, in
     one change, which is the whole lesson. */

  /* ═══ THE ROLL, THE RENAME BOX AND THE ROOM SO FAR ════════════════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     Three things stood here, all three keyed on standing in a room. The
     MEMBER FETCH, which loaded the roll on arrival and not before, because
     the axis could hold many rooms and none of them owed a request until you
     were in it. The RENAME BOX's state, whose only surface was the panel
     that could not mount. And THE ROOM SO FAR — a per-room timeline fetched
     by the same trigger as the roll, because they answered one question at
     two depths: who is here, and how the room came to hold them. It was
     refetched on every re-arrival, since a timeline that never moves is a
     timeline nobody trusts.

     `members` and `setMembers` SURVIVED as empty, and only because
     `canvas/simulation.ts` declared `membersRef` as a required option and
     drew a room's company from it. Nothing filled it, and it went on
     2026-10-15 when that file's group branches did. */
  /* ═══ PROPOSING TO A ROOM, AND WAITING FOR IT TO AGREE ════════════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     A room's board was never edited; it was PROPOSED to and affirmed. That
     was the canon's rule and it was the only honest one for a shared
     sentence — one member rewriting what a group believes would be editing
     other people's minds. So the verb was "put it to them", and the board
     moved when the room agreed. `propose`, `openProposals`, `proposalRead`,
     `proposalReceipt`, `proposalTrouble`, `pendingProposalId`,
     `acceptedVersion`, `loadOpenProposals`, `placeProposal`,
     `watchAcceptedVersion`, `sendProposal`, `answerProposal`, and the two
     pollers — one waiting for an accepted proposal to become a version, one
     refreshing other members' answers while the question was on screen —
     are all gone, with the five routes that answered them.

     IT WAS THE ONLY PLACE IN THIS PRODUCT THAT WAITED ON OTHER PEOPLE, and
     that is worth recording rather than losing: an open proposal was not a
     notification and did not chase you, it sat on the room's wall and you
     found it by being there. If the pulse ever needs that shape again, this
     is what it looked like — affirming was adding your name, and the board
     changed when the room's rule for that was met, not when you pressed. */


  /* ═══ THE FOUR VERBS ON A ROOM, AND THE PANEL THAT HELD THEM ══════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     `leaving` / `closing` / `removing` / `renaming`, `groupTrouble`,
     `leaveThisGroup`, `renameThisGroup`, `closeThisGroup` and `removeMember`
     all stood here, every one of them correct and every one of them
     unreachable. They were reached only through `SpaceSettings`, and that
     panel could never mount — `setSettingsFor` had three writers and all
     three wrote `null`, because its opener went with `.jar-here-list` on
     2026-10-09.

     WHAT IS WORTH KEEPING FROM THE ARGUMENT, since it is the one part of
     this that generalises. `e2e:when-it-fails` had pressed each of these
     verbs against a 500 on the route it rests on and asked whether anything
     on screen said so. Three of the four said nothing: rename was
     byte-identical before and after, and leave and close MURMURED — their
     armed confirm collapsed back to its resting word, which is exactly what
     pressing `stay` does. A collapsing confirm is worse than silence: it is
     the shape of a successful cancel. The cure was prose beside the verb,
     keyed BY VERB so it lands where the press did, since an error at the top
     of a panel with four destructive words in it does not say which one
     refused. That rule outlives rooms — it is why the memory panel's delete
     says what is still true — and `whyFailed` is still how every surface
     here does it.

     The routes are gone too: `PATCH /groups/:id`, `DELETE /groups/:id` and
     `DELETE /groups/:id/members/:profileId` were implemented, owner-gated,
     and are no longer served. */

  /** read by the loop, which is created once and must not close over stale state */

  /* ═══ NAMING AN AGENT LIVES IN SETTINGS, AND ONLY THERE ════════════════
     `agentName`, `agentTrouble` and `makeAgent` came out on 2026-10-15,
     with the one-field dialog they drove.

     THE DIALOG HAD BEEN UNREACHABLE FOR MONTHS. `agentName` doubled as the
     form's OPEN/CLOSED flag, and the only thing that ever opened it was a
     `.jar-newplace-row` button in the new-place sheet, deleted in
     `f918b62f` when the top-left became a switch between me and my agent.
     After that every `setAgentName` call passed `null` except the field's
     own `onChange`, which cannot run until the field is already on screen.
     Nothing could open it, so nothing did.

     IT IS DELETED RATHER THAN REOPENED because the product already has
     this verb and has it in one place: `SettingsPanel`'s Memories group,
     reached from the cog, with its own field and its own `addAgent`. A
     second door to the same act would be fixing an absence nobody has felt
     by adding a duplicate.

     WHAT GOES WITH IT, worth not losing twice: the reason `agentTrouble`
     existed. `e2e:when-it-fails --only make-agent` read SILENT because the
     catch cleared `agentName`, which CLOSED the form — so a refusal and
     pressing `not now` were the same gesture, and nothing said which had
     happened. `SettingsPanel` keeps its own `agentTrouble` for exactly that
     reason; the lesson is held there. */

  /**
   * KEEPING A PICTURE, OR A LINK.
   *
   * The mouth took text only, which left the very first thing this redesign
   * was ever shown — a memory with a photograph inside the glass — unbuildable.
   * It also left the strongest input the pipeline has on the floor: the server
   * fetches a linked page and describes an attached image at capture time, and
   * feeds that text to pattern extraction. A link saved with no words still
   * teaches the archive something.
   *
   * Three steps and the middle one goes straight to storage: mint a URL, PUT
   * the bytes, then tell the server the file belongs to this memory. The
   * memory is created first so there is something to belong to.
   *
   * ── AND THE FIRST STEP IS THE ONE THIS PATH DID NOT HAVE ────────────────
   *
   * FOUR STEPS NOW, BECAUSE THE BYTES ARE READ BEFORE ANYTHING IS SENT.
   * `lib/inspiration-photo.ts` opens with the whole rule in one sentence —
   * "Inspect a small header, not the filename or the browser's MIME guess" —
   * and until today this function did precisely the thing that sentence
   * forbids. It classified what it was storing from `file.type`:
   *
   *     type: file.type.startsWith("image/") ? "image" : "file"
   *
   * `file.type` is NOT a fact about the bytes. It is the operating system's
   * guess from the file's extension, which means the person choosing the file
   * decides it — rename `payload.bin` to `photo.png` and every browser on
   * every platform reports `image/png` for it. On the drag and the paste paths
   * the value does not even come from a chooser the product drew. So the
   * memory card accepted whatever it was handed, at whatever size, and wrote
   * down the name the file gave for itself as if the product had checked.
   *
   * THE ACCEPT ATTRIBUTE WAS NOT THE MISSING CHECK EITHER, and it is worth
   * saying plainly because this picker's `accept` was also wrong (it said
   * `image/*`) and fixing only that would have looked like a fix. `accept`
   * greys out rows in the operating system's file chooser. It is defeated by
   * renaming, by a drag and by a paste; it is a courtesy to somebody picking
   * honestly, and it is never a gate. The door is not the lock.
   *
   * SO IT IS THE SHAPE `addInspirationFiles` ALREADY HAD, twenty lines of code
   * away: `const checked = await inspectInspirationPhoto(file)`, and then
   * every later step reads `checked` rather than `file`. That call sniffs the
   * first 64 bytes for the seven formats this product accepts, enforces
   * `MAX_PHOTO_BYTES` (25 MB) and refuses an empty file — and it returns a
   * `File` re-stamped with the type the BYTES say, so `contentType`,
   * `filename`, `size` and the `"image"` classification below are now
   * statements about what was actually read. The duplicated code was never the
   * problem; one of the two copies silently not being the rule was.
   *
   * WHAT WAS REJECTED: sniffing inside `presignAttachment`, so that no caller
   * could forget. It is the right instinct and the wrong layer — the same
   * endpoint carries the recorder's `audio/webm`, which the photo sniffer
   * refuses by design, so the check would have had to learn which kind of
   * upload it was looking at and would have become a second copy of that
   * decision. The caller knows; `SavesOverlay`'s `attach` is the one that
   * genuinely needs the discrimination, and it is still unfixed (its `onFile`
   * takes both a photo and a clip — see `NoteTools.tsx`'s note on that prop).
   *
   * AND A REFUSAL IS NOW SAID OUT LOUD. The old `catch` was empty under the
   * comment "the memory is already kept; only the picture failed to land",
   * which was true of a network failure and is not true of a refusal: a
   * sniffer rejection is a sentence the person needs — "Use a JPEG, PNG,
   * WebP, GIF, AVIF or HEIC photo." — and swallowing it would mean pressing
   * the control, watching the word change to "adding…" and back, and being
   * told nothing. `whyFailed` is the product's one translation of a failure
   * into words, and it already prefers a thrown `Error`'s own message over
   * the fallback, so the sniffer's sentences arrive intact while a server
   * fault still reads as `worldComposerUploadFailed`.
   */
  const [attaching, setAttaching] = useState(false);
  /** Which memory the refusal belongs to, carried with the words — the same
      shape `proposalTrouble` uses above, for the same reason: a message about
      one card must not appear under another one. */
  const [attachTrouble, setAttachTrouble] = useState<{ id: string; text: string } | null>(null);
  const attachTo = useCallback(async (inspirationId: string, file: File) => {
    setAttaching(true);
    setAttachTrouble(null);
    try {
      /* THE LOCK, BEFORE THE DOOR IS EVEN DISCUSSED. Throws on an empty file,
         on anything over `MAX_PHOTO_BYTES`, and on bytes that are not one of
         the seven formats — whatever the name or the browser's guess claimed.
         Everything below reads `checked`, which carries the type the header
         actually says. */
      const checked = await cleanedForUpload(await inspectInspirationPhoto(file));
      const pre = await presignAttachment({
        filename: checked.name,
        contentType: checked.type,
        size: checked.size,
      }, undefined, { profile: atWallRef.current.kind === 'agent' ? atWallRef.current.id : storageScope?.profileId });
      await uploadToPresignedUrl(pre.uploadUrl, checked, pre.headers);
      const small = await smallPicture(checked);
      await finalizeAttachment({
        /* NOT A GUESS ANY MORE. The sniffer only ever returns one of the seven
           image types, so there is no second branch left to take: the old
           ternary's `"file"` arm existed solely to carry whatever `file.type`
           failed to look like an image. */
        type: "image",
        inspirationId,
        key: pre.key,
        name: checked.name,
        contentType: checked.type,
        size: checked.size,
        ...(small ? { small } : {}),
      });
      /* the detail is re-read so the OPEN memory shows its new attachment;
         nothing on the field waits for it any more — an orb is a disc */
      detailsRef.current.delete(inspirationId);
      void loadDetailRef.current(inspirationId);
    } catch (reason) {
      /* the memory is already kept; only the picture failed to land — and
         WHY it failed to land is now on the card, because the commonest
         reason is a file this product will not take and that is something a
         person can act on. */
      setAttachTrouble({ id: inspirationId, text: whyFailed(reason, say("worldComposerUploadFailed")) });
    } finally {
      setAttaching(false);
    }
  }, [say, whyFailed]);

  /** Search reads the whole archive; opening a result does not depend on the
      bounded field already containing its orb. Queries stay out of the URL. */
  const [seek, setSeek] = useState<string | null>(null);

  /* Principles has a visible home entry. Pulling the creature right and the
     arrow keys remain shortcuts; open menus and sheets own their keys. */
  const creatureDrag = useRef<{ id: number; x: number; y: number } | null>(null);
  const creatureDragged = useRef(false);
  /* A TAP'S MOVE LANDS BEFORE THE WALK. The crossing creature starts from
     the world's body drawn at rest, so a body mid-twirl or mid-leap is eased
     to rest first (a quarter second at most; at once when it is still) and
     the page opens on the frame it lands. */
  const toPrinciples = useCallback(() => {
    const go = () => { commitOpenNote(); openOverHome('principles'); };
    const sim = simApiRef.current;
    if (sim) sim.settleMoves(go); else go();
  }, [commitOpenNote, openOverHome]);
  useEffect(() => {
    if (phase !== 'ready') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Escape') return;
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (isEditableTarget(event.target) || (event.target instanceof Element && event.target.closest('[aria-modal="true"]'))) return;
      /* `prov` too: the claim's roots open as a sheet OVER review, and its own
         Escape must close it rather than end the sitting under it. */
      const nothingOpen = !panelOpen && !mouthOpen && !savedNoteOpen && seek === null && !thingShare && !picturing && !prov;
      /* Esc steps out of review — the cards go, the invitation comes back. */
      if (event.key === 'Escape') {
        /* The stand-in's "<" is the one on screen, so it answers first. */
        if (standInRef.current.standingIn && seek === null && !thingShare && !prov) { event.preventDefault(); event.stopPropagation(); standInRef.current.closePage(); }
        else if (asksHere && atNowView && nothingOpen) { event.preventDefault(); event.stopPropagation(); creatureSpeaks('reading'); }
        else if (reviewing && atNowView && nothingOpen && !harvestWhy) { event.preventDefault(); event.stopPropagation(); leaveReview(); }
        /* With the why panel up, Escape closes the panel; the sitting stays. */
        else if (reviewing && atNowView && nothingOpen && harvestWhy) { event.preventDefault(); event.stopPropagation(); setHarvestWhy(null); }
        return;
      }
      /* There they are the thought before and the one after (`PastThoughts`). */
      if (viewNavigationRef.current.view?.open === 'past') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.jar-pick, .jar-reach, .jar-grounds, .jar-panel, .jar-dial, [role="menu"], [role="radiogroup"], [role="slider"]')) return;
      if (event.key === 'ArrowRight' && atNowView && nothingOpen && !reviewing && holdsPrinciplesRef.current) {
        event.preventDefault(); event.stopPropagation(); toPrinciples();
      } else if (event.key === 'ArrowLeft' && principlesOpen && !principlesCrossing) {
        event.preventDefault(); event.stopPropagation(); openOverHome(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [phase, atNowView, principlesOpen, principlesCrossing, panelOpen, mouthOpen, savedNoteOpen, seek, thingShare, picturing, prov, toPrinciples, openOverHome, reviewing, harvestWhy, inSky, asksHere, creatureSpeaks]);
  /** read by the loop's key handler, which is built once */
  const openSeekRef = useRef<() => void>(() => undefined);
  openSeekRef.current = () => setSeek((s) => (s === null ? "" : s));
  /* `foundRef` AND `readingLit` WENT WITH THE ORBS THEY LIT. A search's
     matches and the saves under the reading you had open were published to
     the field — "this one, and everything else sinks" — and the field
     answered by lighting those orbs and dimming the rest. The orbs are not
     drawn any more, so there was nothing left to light; `foundRef` had no
     writer at all by then. */
  /* `copied` AND `copyInvite` ARE GONE. The invite WAS the link — no email
     to send, no pending state to track, no notification channel this product
     has — you copied it and put it wherever you already talk to these
     people, and anyone holding it could walk in, which was the one thing to
     know about it. Its only control was on `SpaceSettings`, which could not
     mount, so by the end the one reader of `ApiGroupSummary.joinCode` in the
     whole product was the dev fixture. Gone with rooms (founder,
     2026-10-12: "방 없애"). */

  /* ═══ `?join=<code>` NO LONGER OPENS ANYTHING ═════════════════════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     This read the code out of the query, wiped it from the URL immediately
     so a reload could not re-ask and so it could not sit in history or in a
     referrer header, and put up a consent sheet.

     THE REASONING FOR THAT SHEET IS THE BEST THING ROOMS PRODUCED and it is
     kept here deliberately, because the rule generalises to anything this
     product ever does with a link. Joining used to happen OUTRIGHT: someone
     sent you a link, you opened it, and you were in the room rather than
     looking at a form asking you to paste what you had just clicked. What
     that missed is what joining DOES — a room's ground was its members'
     public inspirations and its wall their shared signals, so being in one
     was a DISCLOSURE: your public memories became visible to everyone in it
     and your name joined its roll. Clicking a link is not consent to that.
     Any page, any redirect, any message containing that URL could enrol
     you, and the first you would know of it was finding yourself in a room.
     So the link still did the work and you were still asked before anything
     was disclosed.

     WHY THE DOOR CLOSES ANYWAY. There was nothing on the other side of it to
     leave. Rooms kept their way in and lost every way out when
     `.jar-here-list` went on 2026-10-09 — see the tombstone at the sheet's
     old render site for the proof — and a consent sheet for a one-way door
     is a politeness, not a choice. */

  /* ═══ EVERY SHEET CLOSES THE SAME TWO WAYS ═══
     The founder ruled it about the make-another-place sheet ("if click
     outside modal, close it") and about the dial's rail the same day; it is
     not a fact about those two. The sheets below closed only by finding
     their own small word, and the way out of the last sheet is never where
     the way out of this one is. See `lib/dismiss.ts` for why pointerdown and
     why Escape stops propagating.

     IT WAS FIVE, THEN THREE, AND IT IS ONE — and the count keeps falling for
     the reason that argues FOR the hook rather than against it: each surface
     takes its own way out with it and nothing has to be remembered here. The
     account sheet became a card under the settings cog that closes from
     inside the top bar; the antechamber moved to `pages/Profile` as a
     `DialogSurface` that owns its dismissal; both left without this comment
     noticing. A ROOM'S SETTINGS AND THE JOIN SHEET went on 2026-10-12 with
     rooms themselves (founder: "방 없애") — the first could never mount, and
     the second was the way into a place with no way out. What remains is a
     statement's provenance, which is reached from the poster and dismissed
     by pressing away from it. */
  const closeProv = useCallback(() => setProv(null), []);
  useDismissAway(prov !== null, closeProv, KEEP_PROV);

  /**
   * EDITING, AND THE ONE RULE THAT GOVERNS ALL THREE LAYERS.
   *
   * The canon makes every layer human-modifiable and settles the conflict with
   * regeneration the same way everywhere: a human edit LOCKS the thing. The
   * server never rewrites words a person touched; it keeps attaching evidence
   * underneath them. So editing is not a convenience here, it is the act that
   * converts a machine's reading into your own sentence — and it is the last
   * thing the archive could do that this world could not.
   *
   * One editor for all three, because they are the same gesture on different
   * layers: open the words, change them, keep them — and one BINDING for all
   * three, which is the part this line is about. As three loose names it was
   * free in the ready field, the sky and the reading panel at once, and step
   * 4d of `docs/goals/close-the-two-gaps.md` measured it as the last shared
   * mutable channel running between them. `space/editing.ts` holds the act
   * itself; its header carries the canon rule above and the silent freeze the
   * shape is chosen to avoid.
   */
  const editing = useEditing({
    offline: offlineRef,
    details: detailsRef,
    setInspirations,
    setSignals,
    setNotes,
    setTopOfMind,
    setAdopted,
    setSelectedId,
    reloadReading: async () => { absorbBoard(await loadPersonalReading()); },
    beginReadingMutation,
    onInspirationSaved: (made) => { sourceListMutationRef.current += 1; if (made.processing) sourceProcessing.track(made.id, made.processing); },
    /* THE CARD SHOWS THE WORDS IT JUST KEPT — the server's row when one came
       back, or the typed words (a fixture world) — rather than the words from
       before the edit. */
    onMemoryKept: (id, text, made) => {
      /* the kept words are now the newest thing this card knows: any read
         still out (a Try again) is older than them */
      panelReadTokenRef.current += 1;
      const fresh = made && made.id === id && Array.isArray(made.attachments) ? toInspirationDetail(made) : null;
      setPanel((p) => {
        if (!p || (p.id !== id && p.detail?.id !== id)) return p;
        if (fresh) return { ...p, detail: fresh, partial: false };
        return p.detail ? { ...p, detail: { ...p.detail, text, preview: inspirationPreview(text, p.detail.attachments) } } : { ...p, keptText: text };
      });
    },
    /* the empty-words rule (`lib/note-words.ts`) counts what the memory holds
       besides its words */
    memoryAttachmentCount: (id) => {
      const shown = panelNowRef.current;
      return (shown?.detail && (shown.detail.id === id || shown.id === id) ? shown.detail : detailsRef.current.get(id))?.attachments.length ?? 0;
    },
    /* the profile the card was read with — an agent's wall reads its own */
    memoryProfile: () => (atWallRef.current.kind === 'agent' ? atWallRef.current.id : storageScope?.profileId),
    onEntrySaved: () => {
      readingMutationRef.current += 1;
      readingNeedsLatestRef.current = true;
      void loadPersonalReading().then((tom) => absorbBoard(tom)).catch(() => setReadingCheckFailed(true));
    },
  });
  /* A REFUSED PICTURE IS NEWS FOR AS LONG AS THE EDIT IS OPEN, AND NOT ONE
     MOMENT AFTER. `attachTrouble` is written by `attachTo` and shown under the
     editing foot; closing the edit and opening it again is somebody starting
     over, so the sentence about the file they chose a minute ago would arrive
     as an accusation with no act in front of it. Cleared on the transition
     rather than inside `editing.leave`, which belongs to `space/editing.ts`
     and knows nothing about attachments — the same reason the recorder's
     notice is cleared by the notepad and not by the recorder. The id is read
     off `editing.open` rather than the object itself: the hook builds a fresh
     object every render, and a dependency that changes every render is an
     effect that runs every render. */
  const editingOpenKey = editing.open ? `${editing.open.kind}:${editing.open.id}` : null;
  useEffect(() => { setAttachTrouble(null); }, [editingOpenKey]);
  // Revalidate the version already on screen. This can withdraw stale support
  // without replacing it with a newly generated sentence while someone reads.
  useEffect(() => {
    if (offlineRef.current || atWall.kind !== "self" || !topOfMind?.id || editing.open || readingRefresh.busy) return;
    let active = true;
    let controller: AbortController | null = null;
    let timeout: number | null = null;
    let inFlight = false;
    const verify = async (manual = false) => {
      const shown = latestReadingRef.current;
      if (!active || !shown || inFlight || readingActionsPendingRef.current || document.hidden || isEditableTarget(document.activeElement)) return;
      const mutation = readingMutationRef.current;
      const needsLatest = readingNeedsLatestRef.current;
      inFlight = true;
      /* What stands may be of an earlier reading: the two are asked for in turn, one at a time. */
      const older = olderReadings.current, earlier = !needsLatest && !manual && older.ids.length && older.turn++ % 2 === 0 ? older.ids[(older.turn >> 1) % older.ids.length]! : null;
      if (manual) setReadingChecking(true);
      controller = new AbortController();
      const signal = controller.signal;
      let timedOut = false;
      const deadline = new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => {
          timedOut = true; controller?.abort(); reject(new Error("Reading check timed out"));
        }, 30_000);
      });
      try {
        if (earlier) { await Promise.race([older.ask(earlier, signal), deadline]).catch(() => undefined); return; }
        const checked = await Promise.race([needsLatest ? loadPersonalReading(signal)
          : loadTopOfMindVersion(shown.id, storageScope?.profileId, signal), deadline]);
        if (!active || mutation !== readingMutationRef.current || (!needsLatest && latestReadingRef.current?.id !== shown.id)) return;
        if (!needsLatest && checked?.id !== shown.id) throw new Error("Reading check returned a different version");
        absorbBoard(checked, !needsLatest);
      } catch {
        if (active && (timedOut || !signal.aborted)) setReadingCheckFailed(true);
      } finally {
        if (timeout !== null) window.clearTimeout(timeout);
        inFlight = false;
        if (active) setReadingChecking(false);
      }
    };
    verifyReadingRef.current = (manual = true) => { void verify(manual); };
    const onFocus = () => { void verify(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const interval = window.setInterval(onFocus, 30_000);
    return () => {
      active = false; controller?.abort();
      if (timeout !== null) window.clearTimeout(timeout);
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      verifyReadingRef.current = () => {};
      setReadingChecking(false);
    };
  }, [topOfMind?.id, atWall.kind, Boolean(editing.open), readingRefresh.busy, storageScope?.profileId, absorbBoard, loadPersonalReading]);
  /* the one thing `stepToMemory` needs and cannot close over: see its note */
  leaveWordsRef.current = () => {
    if (editing.open) editing.leave();
  };

  /**
   * THROW IT AWAY, FOR REAL.
   *
   * The server goes first here, which is the opposite of the mouth's optimism
   * and deliberately so: a keep that fails can be re-typed from the words
   * still on screen, and a delete that fails after the orb is gone leaves the
   * person believing they threw away something that is still there. So the
   * light only goes out once the archive has agreed.
   *
   * The orb does not pop: it leaves the way anything leaves this world, and
   * the panel closes with it.
   */
  /* `panelIsPublic` IS GONE TOO. It resolved whether this memory was open to
     the rooms this account was in, preferring the detail once it landed and
     falling back to the archive's own copy so the word was right from the
     first frame — and it was the last reader in the product of
     `Inspiration.isPublic`, which is the last reader of
     `inspirations.visibility`. The control it fed was removed on 2026-10-12
     with rooms; the column and everything stored in it are deliberately
     untouched. See the tombstone at the control's site in the card's head. */
  /**
   * THE MEMORY'S OWN WORDS ARE THE EDITOR.
   *
   * There used to be an `edit` verb in the row at the bottom, and pressing it
   * opened a second box UNDER the memory holding a copy of the same text. So
   * the panel showed the words twice — read them up here, change them down
   * there — and the founder said what that is: "its weird that you read on
   * top and edit at the bottom. just make it editable no matter what. dont
   * have separate edit button."
   *
   * Now the paragraph IS the control. Press it anywhere and it becomes a
   * field in the same place, at the same measure, in the same face, with the
   * caret where you pressed — nothing moves, nothing is duplicated, and there
   * is no verb to find first.
   *
   * WHY NOT SIMPLY ALWAYS A FIELD. The resting paragraph lights the spans a
   * signal actually read out of this memory (`markPassages`), which is the
   * receipt behind every claim the sky makes about you. A textarea cannot
   * carry marks. So the words are lit while you are reading them and plain
   * while you are changing them, which is also the honest thing to show: what
   * you are typing into is the text, not the reading of it.
   */
  const panelEditRef = useRef<HTMLTextAreaElement | null>(null);
  /** Where the press landed, so the caret opens there rather than at the end. */
  const panelCaretRef = useRef<number | null>(null);
  /* The field is exactly as tall as its words. A fixed `rows` would either
     letterbox a long memory or leave a short one sitting in a pit, and both
     are a change of shape at the moment the press asks for none. */
  const growPanelEdit = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  const beginPanelEdit = useCallback(
    (ev: ReactMouseEvent<HTMLParagraphElement>) => {
      if (!panelId || editing.open) return;
      /* NEVER AN EDITOR SEEDED FROM A PREVIEW OR A STALE COPY (P0,
         2026-10-17). This fell back to `panelBall.textPreview` — a cut
         ending in "…", or an attachment label — while the full read was out
         or after it failed, and the edit then PATCHed that back as the whole
         text. A panel that is partial (still opening, or failed) has no edit
         to offer. */
      /* A PANEL WITHOUT ITS FULL TEXT HAS NO EDIT TO OFFER: it is saying
         "Couldn't load the rest" with Try again, and that is the way on. */
      if (!panel || panel.id !== panelId || panel.partial || panel.pending) return;
      /* THE CARET GOES WHERE THE FINGER WENT. Without this the press lands
         you at the end of a page of text and you scroll back to the sentence
         you meant — which is the same "find your place again" cost the
         separate box had, moved rather than removed. Both spellings, because
         the standard changed names and neither browser family has both. */
      let at: number | null = null;
      const doc = document as Document & {
        caretPositionFromPoint?: (x: number, y: number) => { offset: number } | null;
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
      };
      try {
        const pos = doc.caretPositionFromPoint?.(ev.clientX, ev.clientY);
        if (pos) at = pos.offset;
        else {
          const range = doc.caretRangeFromPoint?.(ev.clientX, ev.clientY);
          if (range) at = range.startOffset;
        }
      } catch {
        /* no caret API here: the field opens at the end, which is the old
           behaviour and never wrong, only less kind */
      }
      panelCaretRef.current = at;
      /* A MEMORY WITH NO SERVER DETAIL (kept a moment ago, or a fixture's)
         is complete as shown: its words are the ones typed. */
      if (!panel.detail) {
        editing.begin("memory", panelId, panel.keptText ?? panelBall?.textPreview ?? "");
        return;
      }
      /* THE FULL TEXT IS ON THE CARD: the edit opens inside the tap (so a
         phone raises its keyboard, and the caret lands in the words the
         finger touched), seeded from it — never from a preview. */
      editing.begin("memory", panelId, panel.detail.text);
    },
    [panelId, editing, panel, panelBall],
  );

  /* ═══ `togglePublic` AND `publishing` ARE GONE ══════════════════════════
     Founder, 2026-10-12: remove the memory's private/public toggle with
     rooms.

     It PATCHed `visibility` and then corrected three copies of the flag, and
     the reason it had to correct three is worth keeping where the next
     optimistic write will be written: `panelIsPublic` read
     `panel.detail.isPublic` FIRST and fell back to the archive. So an earlier
     version sent the request, the server changed the row, the archive was
     corrected — and the word on screen did not move, because the stale DETAIL
     kept winning (founder, 2026-08-25: "private doesn't switch to public").
     The detail lands the instant a card opens, so that was every press after
     the first frame, which is every press. The fix was to write the archive,
     the cached detail (`detailsRef`, which is what a re-open serves from) and
     the live panel state together. A failure said WHY, in the mouth, because
     a privacy control going quiet is not an honest report.

     CORRECTION (2026-10-15): this said "`panelIsPublic` ITSELF STAYS … it is
     the one remaining reader of `Inspiration.isPublic`". IT DOES NOT STAY.
     `panelIsPublic` does not exist anywhere in `src` — the only occurrences
     of the name are these comments, and the tombstone 90 lines above this one
     already says it "IS GONE TOO". Two tombstones in one file, flatly
     contradicting each other, and the WRONG one was load-bearing: it was the
     stated reason `Inspiration.isPublic` is kept alive.

     SO `Inspiration.isPublic` NOW HAS NO READER AT ALL. It is written in
     `lib/data` (twice) and in the fixtures, and read nowhere — write-only,
     not "read by the panel". It is left in place for now rather than removed
     in this pass: it is a derived boolean threaded through ten test fixtures,
     so taking it out is a mechanical change that deserves its own commit
     rather than a quiet rider on this one. The COLUMN stays regardless;
     `inspirations.visibility` is the server's and no migration touches it. */

  /** What was said of a save goes with it, and so does a line that rests on it, wherever it was deleted. */
  const momentLost = useCallback((serverId: string) => {
    pairGone(serverId); onlyTyped(storageScope, `heard:${serverId}:`, '');
    keptRef.current.changed(serverId, true);
    deletedHere.current.add(serverId); stays.spend('pair', 'months', 'asked', 'principles', 'last-night');
  }, [pairGone, stays, storageScope]);
  const pastAgain = useRef<() => void>(() => undefined);
  const inspirationRemovedFromView = useCallback((serverId: string, visualId = serverId) => {
    pastAgain.current();
    sourceListMutationRef.current += 1;
    momentLost(serverId);
    /* ONLY IF IT IS STILL THE ONE OPEN. A delete is a round trip, and a
       person who pressed delete on A and stepped to B before it landed was
       having B's panel closed under them by A's answer. */
    setSelectedId(current => (current === visualId || current === serverId ? null : current));
    simApiRef.current?.unborn(visualId);
    bornRef.current = bornRef.current.filter(row => row.id !== visualId && row.sigId !== serverId);
    inspirationsRef.current = inspirationsRef.current?.filter(row => row.id !== visualId && row.id !== serverId) ?? null;
    setInspirations(rows => rows?.filter(row => row.id !== visualId && row.id !== serverId) ?? rows);
    detailsRef.current.delete(serverId);
    for (const [signalId, rows] of evidenceBySignalRef.current) evidenceBySignalRef.current.set(signalId, rows.filter(row => row.inspirationId !== serverId));
    setCitations(rows => new Map([...rows].map(([key, evidence]) => [key, evidence.filter(row => row.inspirationId !== serverId)])));
    setProv(current => current ? {...current, rows: current.rows.filter(row => row.inspirationId !== serverId)} : null);
    setProvFull(current => current?.id === serverId ? null : current);
    setProvenance(current => {const next = new Map(current); next.delete(serverId); return next;});
    skyReadSequence.current += 1;
    void readSkyRef.current().catch(() => undefined);
  }, [momentLost]);

  /* WHICH MEMORIES HAVE A DELETE OUT, by id. One "going" step in `forget`
     used to stand for all of them: it was reset when the reader stepped to
     another memory, so stepping back to A while A's delete was out offered
     Delete again (a second request for the same memory), and the one flag
     could only ever describe one memory. Tracked per memory, B can be
     deleted while A's request is out, and A says "Deleting" whenever it is
     on screen until its own answer lands. */
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(() => new Set());
  /* WHICH MEMORIES' LAST DELETE FAILED, by id, for the same reason: a
     failure kept in `forget` was reset by stepping away, so returning to A
     no longer said its delete had not gone through. It clears when A's
     delete is pressed again. */
  const [deleteFailed, setDeleteFailed] = useState<ReadonlySet<string>>(() => new Set());
  const forgetIt = useCallback(() => {
    simApiRef.current?.acknowledge("let-go");
    const id = panelId;
    if (!id || deleting.has(id)) return;
    const without = (current: ReadonlySet<string>) => {
      if (!current.has(id)) return current;
      const next = new Set(current); next.delete(id); return next;
    };
    if (offlineRef.current) {
      /* nothing behind the world to delete from, and pretending otherwise
         would be the one lie the fixture is built to never tell */
      setForget({ id: null, step: "rest" });
      return;
    }
    setForget({ id, step: "rest" });
    setDeleteFailed(without);
    setDeleting(current => new Set(current).add(id));
    /* Cleared AFTER the view has been told, in the same handler: cleared
       first (in a `finally` ahead of the `then`), the memory rendered one
       frame with Delete offered again before it was removed. */
    const settled = () => setDeleting(without);
    const serverId = panelBall?.sigId ?? id;
    deleteInspiration(serverId)
      .then(() => {
        inspirationRemovedFromView(serverId, id);
        forgetFilmPick(storageScope, serverId);
        forgetCardLine(storageScope, serverId);
        settled();
        /* `forget` is per memory: if the reader has moved to another one
           while this was in flight, that one's state is not ours to reset. */
        setForget(current => (current.id === id ? { id: null, step: "rest" } : current));
      })
      .catch(() => {
        /* IT IS STILL THERE, AND THE WORLD STILL SHOWS IT. Not back to the
           ask: the ask is a sentence about what a signal loses, and nothing
           about this failure is that. Its own state, its own line. And only
           on the memory that failed — written unconditionally, A's failure
           printed "didn't go through" on whatever B was open by then. */
        setDeleteFailed(current => new Set(current).add(id));
        settled();
      });
  }, [panelId, panelBall, deleting, inspirationRemovedFromView, storageScope]);

  /** Open the answers already on this save. A read, with nothing to write. */
  const openReflections = useCallback(() => {
    if (!panelId || !panelBall) return;
    /* `if (panelBall.col !== undefined && !panelBall.own) return;` STOOD HERE
       — another member's save is theirs, and so are its answers. `col` and
       `own` are set by nothing now (the room orb went on 2026-10-12; see the
       tombstone in `space/inspiration/orb.ts`), so the first half read
       `undefined !== undefined` on every orb and the guard could never fire.
       Every save this panel can open is yours or your agent's. */
    setReflectOpen(true);
    viewNavigationRef.current.write({ ...observedRef.current, inspirationId: panelBall.sigId ?? panelId, reflectionId: 'open' }, { observed: true });
  }, [panelId, panelBall]);

  /* `reflectionRemoved`, `reflectionSaved` and `synchronizeReflections` are
     GONE (2026-10-10), and so is the writing flow whose four call sites were
     their only callers: `ReflectionFlow` inside the save's panel, the
     standalone reflect sheet, and `ReviewPanel`'s two. They kept the field,
     the archive counts, the evidence quotes and the simulation in step with
     an answer being written or deleted; nothing writes or deletes an answer
     from this client any more, so keeping them would have been three handlers
     waiting for an event the product cannot raise. Look for them under those
     names in git history alongside `components/ReflectionFlow.tsx`.
     The answers THEMSELVES are untouched: they arrive on the save
     (`detail.reflections`) and are rendered read-only in the panel. */

  /* The passages worth marking inside the text: the words a PATTERN carried
     out of this memory, and only those. The second tier used to be the
     judge's "sparks", which the rebuild parked along with its table — so
     rather than fill the gap with something else, the panel marks less. A
     memory no pattern has quoted is shown unmarked, which is honest. */
  const panelMarks = useMemo(() => {
    const out: Array<{ text: string; tier: "source" | "spark" }> = [];
    if (panelBall?.quote) out.push({ text: panelBall.quote, tier: "source" });
    return out;
  }, [panelBall, citations]);

  /**
   * A LONG MEMORY OPENS AT THE PART THAT MATTERED.
   *
   * Something worth keeping can be a whole pasted page, and the span a
   * pattern actually read out of it can be four lines from the bottom. The
   * panel opened at the top regardless, so the answer to "which part of this
   * produced that?" was there but below the fold — present, and functionally
   * hidden, which is the worst of both.
   *
   * So when the text is long enough to scroll AND something in it is marked,
   * the panel opens scrolled to the mark, with a little room above it so the
   * sentence still has the context it lived in. Short memories are untouched:
   * scrolling a memory that fits is motion that explains nothing.
   *
   * It reads geometry after layout, so it must run in a layout effect — a
   * scroll set after paint is a visible jump rather than an opening position.
   */
  useLayoutEffect(() => {
    if (!panelOpen) return;
    const box = panelRef.current;
    const text = panelTextRef.current;
    if (!box || !text) return;
    /* nothing to lead with, or nothing to lead past */
    if (box.scrollHeight <= box.clientHeight + 8) return;
    const mark = text.querySelector("mark");
    if (!(mark instanceof HTMLElement)) return;
    const above = 96; /* the lines it lived among, kept in view */
    const want = mark.offsetTop - above;
    if (want > 8) box.scrollTop = want;
  }, [panelOpen, panelId, panel]);

  /* the marks wear the orb's own colour, never a highlighter yellow */
  const markStyle = useMemo(
    /* The mark wears the light every orb wears — there is one, now, and it is
       the one the whole page is lit by. It used to be the tapped orb's own
       hash-picked tint — a hue that meant nothing, sitting inside the person's
       own sentence. */
    () => ({ "--jar-mark": "var(--jar-live)" }) as CSSProperties,
    [],
  );

  // Background processing is operator-owned. Adopt its completed reading on
  // an idle Home screen without showing a queue or moving an open page.
  const backgroundReadingIdle = phase === 'ready' && readingLoadPhase === 'ready' && !offline &&
    !readingRefresh.busy && atNow && !inField && !inSky && !reflectOpen && !editing.open && !mouthOpen && inspirationSave.phase === 'idle';
  const backgroundReadingIdleRef = useRef(backgroundReadingIdle);
  backgroundReadingIdleRef.current = backgroundReadingIdle;
  useEffect(() => {
    if (!backgroundReadingIdle || sourceProcessing.phase !== 'ready' || sourceProcessing.busy || isEditableTarget(document.activeElement)) return;
    void sourceProcessing.open(async (result, current) => {
      const fetched = await loadPersonalReading();
      if (!current() || !backgroundReadingIdleRef.current || isEditableTarget(document.activeElement)) return false;
      const next = acceptsReadingSnapshot(latestReadingRef.current, fetched, storageScope?.profileId) ? fetched : latestReadingRef.current;
      if (result.topOfMindId && (!next || next.version < result.version || (next.version === result.version && next.id !== result.topOfMindId))) {
        throw new Error('The completed reading is not available yet');
      }
      if (!absorbBoard(next)) throw new Error('Reading changed while opening');
    });
  }, [backgroundReadingIdle, sourceProcessing.phase, sourceProcessing.busy, sourceProcessing.open, loadPersonalReading, absorbBoard, storageScope?.profileId]);
  /* A FAILED READING USED TO BE SILENT HERE — see `use-reading-paused.ts`. */
  const readingPaused = useReadingPaused(phase === 'ready' && !offline);

  const appliedViewKey = useRef<string | null>(null), viewRequest = useRef(0);
  /** The address the world last finished applying (or was told it already shows). */
  const appliedViewHref = useRef<string | null>(null);
  const canonicalizeViewRef = useRef(false);
  const [viewSettled, setViewSettled] = useState(0);
  const latestViewKey = useRef(viewNavigation.key); latestViewKey.current = viewNavigation.key;
  if (appliedViewKey.current !== viewNavigation.key) restoringViewRef.current = true;
  useEffect(() => {
    if (phase !== 'ready' || appliedViewKey.current === viewNavigation.key) return;
    const desired = viewNavigation.view;
    const applied = appliedViewHref.current, hrefAt = viewNavigation.href;
    if (viewNavigation.own.current === viewNavigation.href) {
      viewNavigation.own.current = null; appliedViewKey.current = viewNavigation.key; appliedViewHref.current = hrefAt; restoringViewRef.current = false; return;
    }
    /* AN ENTRY THAT DIFFERS ONLY BY THE OPEN NOTE costs no restore pass. A
       note opening, Back to the list, Forward into it again: the world behind
       the archive has not moved, and re-applying it (clearing the selection,
       re-seeking the camera) for a page inside the archive would be the world
       moving when the person did not move it. */
    const noteless = (href: string) => { const [path = '/', search] = href.split('?'); const read = readViewLocation(path, search ? `?${search}` : ''); return read ? viewHref({ ...read, note: null }) : href; };
    if (desired && applied !== null && applied !== hrefAt && noteless(applied) === noteless(hrefAt)) {
      appliedViewKey.current = viewNavigation.key; appliedViewHref.current = hrefAt; restoringViewRef.current = false; return;
    }
    const target = desired && (desired.wallId === storageScope?.profileId ? walls.find((wall) => wall.kind === 'self') : resolveViewWall(desired, walls));
    if (!target || !desired) { setNavigationProblem('unavailable'); appliedViewKey.current = viewNavigation.key; appliedViewHref.current = null; restoringViewRef.current = false; return; }
    /* A PASS IS UNDER WAY, so nothing is applied until it finishes: an entry
       that differs from the last applied one only by `note=` must not skip a
       restore that never completed (a note opened, or a Back, mid-pass). */
    appliedViewHref.current = null;
    const serial = ++viewRequest.current, key = viewNavigation.key, controller = new AbortController();
    let timer = 0, stage = 'wall', loading = false, canceled = false;
    const current = () => !canceled && !controller.signal.aborted && viewRequest.current === serial && latestViewKey.current === key;
    setNavigationProblem(null);
    linkedReflectionRef.current = null;
    setReflectOpen(false); setSelectedId(null); setDetachedInspiration(null);
    setSeek(desired.find ? viewNavigation.query : null);
    /* THE ARRIVAL A HANDED PRESS OPENED THE NOTE OVER CLOSES NOTHING (January 10 walked, 2026-12-30).
       Home ready and its draft ready in one turn, this pass ran after the press and shut the note it had just
       opened; the note came back a moment later, but a closed note stops the microphone, so a voice pressed in
       a talk was an empty page. */
    if (desired.compose || openedOverRef.current !== key) setMouthOpen(desired.compose);
    openedOverRef.current = null;
    const finish = () => { if (current()) { appliedViewKey.current = key; appliedViewHref.current = hrefAt; restoringViewRef.current = false; canonicalizeViewRef.current = true; setViewSettled((value) => value + 1); } };
    const run = async () => {
      if (!current()) return;
      const sim = simApiRef.current;
      if (!sim || sim.navigationState().moving) { timer = window.setTimeout(() => void run(), 80); return; }
      const actual = sim.navigationState();
      if (actual.wall.kind !== target.kind || actual.wall.id !== target.id) { sim.goToWall(target.col); timer = window.setTimeout(() => void run(), 80); return; }
      if (stage === 'wall') {
        stage = 'section';
        sim.windTo(desired.at ?? Date.now()); parkedRef.current = desired.at; setParkedAt(desired.at); setAtNow(desired.at === null);
        applyChromeRef.current(desired.at ?? Date.now());
      }
      if (actual.section !== desired.section) {
        if (desired.section === 'field') sim.toGround(); else if (desired.section === 'sky') sim.toSky(); else sim.toTop();
        timer = window.setTimeout(() => void run(), 80); return;
      }
      if (loading) return;
      if (!desired.inspirationId) { finish(); return; }
      loading = true;
      try {
        let detail: InspirationDetail | null = null, ball: Ball;
        /* A ROOM WAS THE OTHER BRANCH, and it was the careful one: it forced
           a fresh verified read, remembered that read's LEASE TOKEN, fetched
           the one memory, and threw `Room changed` if the token had moved
           underneath it — because resolving a link into somebody else's
           ground must not succeed against a snapshot whose permission has
           since been revoked. It also refused a `?reflection=` on a memory
           that was not yours, since a reflection is private even where the
           memory it hangs on is shared. Both are gone with rooms (founder,
           2026-10-12: "방 없애"), and with them the only path in this file
           that ever resolved a link to a memory this account does not own. */
        detail = await loadInspiration(desired.inspirationId, target.kind === 'agent' ? target.id : storageScope?.profileId, controller.signal);
        if (!current()) return;
        ball = makeBall(seedOf(detail, skyRef.current.citations, skyRef.current.signals, skyRef.current.posterSignalIds, skyRef.current.principleSignalIds));
        ball.sigId = detail.id;
        if (!current()) return;
        if (desired.reflectionId && desired.reflectionId !== 'open' && !detail?.reflections.some((row) => row.id === desired.reflectionId && !row.skipped)) throw new Error('Reflection unavailable');
        if (detail) detailsRef.current.set(detail.id, detail);
        linkedReflectionRef.current = { panelId: ball.id, open: Boolean(desired.reflectionId) };
        setDetachedInspiration({ wall: spaceKey(target), ball, detail });
        if (ballsRef.current?.byId.has(ball.id)) { sim.release(); sim.select(ball.id); }
        setSelectedId(ball.id); setPanel({ id: ball.id, detail, partial: false }); setPanelOpen(true);
        timer = window.setTimeout(finish, 0);
      } catch (error) { if (current()) { setNavigationProblem(error instanceof ApiError && error.status === 404 ? 'unavailable' : 'retryable'); finish(); } }
    };
    void run();
    return () => { canceled = true; controller.abort(); window.clearTimeout(timer); };
  }, [viewNavigation.key, phase, walls]);
  useEffect(() => {
    const linked = linkedReflectionRef.current;
    if (!linked || linked.panelId !== panelId) return;
    linkedReflectionRef.current = null; setReflectOpen(linked.open);
  }, [panelId, viewSettled]);

  const selectedViewBall = selectedId ? ballsRef.current?.byId.get(selectedId) ?? (detachedInspiration?.ball.id === selectedId ? detachedInspiration.ball : null) : null;
  const observedView: ViewLocation = { ...EMPTY_VIEW, wallId: atWall.kind === 'self' ? null : atWall.id,
    label: atWall.kind === 'self' ? undefined : (walls.find((wall) => wall.id === atWall.id)?.name ?? atWall.name),
    /* `memberId` was whose ground you were standing in on a room's wall, so
       the address was bookmarkable down to the member. There are no rooms
       and no members; `lib/view-location.ts` still parses the field, which
       is deliberate — see its own note on reading old links. */
    section: inSky ? 'sky' : inField ? 'field' : 'top', at: parkedAt, memberId: null,
    inspirationId: selectedViewBall?.sigId ?? selectedId,
    reflectionId: reflectOpen ? (requestedViewRef.current?.inspirationId === (selectedViewBall?.sigId ?? selectedId) ? requestedViewRef.current?.reflectionId ?? 'open' : 'open') : null,
    find: seek !== null, compose: mouthOpen,
    principleId:viewNavigation.view?.principleId??null,
    sharePrinciple:viewNavigation.view?.sharePrinciple??false,conversationId:viewNavigation.view?.conversationId??null,
    /* WHAT IS HELD UP IS NOT SOMETHING THE WORLD OBSERVES, so it is carried
       rather than derived — the same as the review, the conversation and the
       share above it.

       This line is load-bearing and its absence was a real bug, not a test
       artefact. The effect below rewrites the address from `observedView`
       eighty milliseconds after anything the camera can see changes, which is
       how "the world never moves unless the user moved it" is enforced. But
       anything NOT in this object is not preserved by that rewrite — it is
       ERASED by it. So opening your inspirations worked, and then a tick
       later the canonicaliser replaced the URL without `open` and the overlay
       vanished on its own.

       Every field here that reads `viewNavigation.view?.x ?? null` is a field
       that belongs to a surface over the world rather than to the world, and
       the pattern is the reminder: a new one has to join this list on the day
       it is added, or it will appear to work and then undo itself. */
    open:viewNavigation.view?.open??null,
    /* The note open in the archive is one of those surfaces: carried, or
       the canonicaliser would erase its address a tick after it opened. */
    note:viewNavigation.view?.note??null,
    /* And the shared list its place was opened for. */
    list:viewNavigation.view?.list??null,
    /* And whose page is open (`LinePage`), for the same reason. */
    line:viewNavigation.view?.line??null };
  const observedHref = viewHref(observedView), observedRef = useRef(observedView); observedRef.current = observedView;
  useEffect(() => {
    if (phase !== 'ready' || restoringViewRef.current || navigationProblem) return;
    let timer = 0;
    const record = () => {
      if (restoringViewRef.current) return;
      if (simApiRef.current?.navigationState().moving) { timer = window.setTimeout(record, 80); return; }
      const nav = viewNavigationRef.current, previous = nav.view, next = observedRef.current;
      const samePlace = previous?.wallId === next.wallId && previous.section === next.section && previous.at === next.at && previous.memberId === next.memberId;
      const closing = samePlace && Boolean(previous?.inspirationId && !next.inspirationId || previous?.reflectionId && !next.reflectionId || previous?.find && !next.find || previous?.compose && !next.compose);
      const sameView = samePlace && previous.inspirationId === next.inspirationId && previous.reflectionId === next.reflectionId && previous.find === next.find && previous.compose === next.compose;
      nav.write(next, { observed: true, replace: canonicalizeViewRef.current || closing || sameView || observedHref === nav.href, query: seek ?? '' });
      canonicalizeViewRef.current = false;
    };
    timer = window.setTimeout(record, 80);
    return () => window.clearTimeout(timer);
  }, [observedHref, seek, phase, navigationProblem, viewSettled]);

  const openSearchResult = (row: { id: string }) => {
    viewNavigation.write({ ...EMPTY_VIEW, wallId: atWall.kind === 'agent' ? atWall.id : null,
      label: atWall.kind === 'agent' ? atWall.name : undefined, section: 'field', inspirationId: row.id }, { query: seek ?? '' });
  };
  const copyInspirationLink = async (reflectionId: string | null = observedView.reflectionId) => {
    const since = sinceNow(); barDone('copy');
    try { await navigator.clipboard.writeText(publicWebOrigin() + viewHref(!reflectionId && !observedView.wallId && observedView.inspirationId
      ? { ...EMPTY_VIEW, open: 'saves', note: observedView.inspirationId }
      : { ...observedView, reflectionId, find: false })); since.say(say('worldLinkCopied')); }
    /* The page it was pressed on covers the bubble, so it is the bar's to say. */
    catch { setBarSays({ about: 'copy', words: say('worldLinkCopyFailed') }); }
  };

  /* ═══ "WHY?" — THE SAVES BEHIND A READ (design F2, from #463) ═════════
     Read through each cited signal's own `inspirationIds` (`citations` is
     keyed the other way, a save → the signals citing it), in the order the
     signals are cited, at most three (the bubble holds three rows without
     scrolling, as drawn), each said by the save's own preview. */
  /* WHICH SAVES, before whether they are loaded: the first three cited, in
     the order the signals cite them. */
  const whyIds = (entry: Entry | null, limit = 3): string[] => {
    const ids: string[] = [];
    for (const cited of entry?.citedSignals ?? []) {
      for (const id of signals?.find(row => row.id === cited.id)?.inspirationIds ?? []) {
        if (!ids.includes(id)) ids.push(id);
        if (ids.length >= limit) return ids;
      }
    }
    return ids;
  };
  /* A CITED SAVE OUTSIDE THE LOADED WINDOW IS READ, NOT DROPPED (code
     review, 2026-11-08): the field loads the newest saves, and a read can
     rest on an older one. Its words are fetched once and kept here. */
  const [whyFetched, setWhyFetched] = useState<ReadonlyMap<string, { preview: string; photoId: string | null; wordless: boolean }>>(new Map());
  const whyFor = (entry: Entry | null): Array<{ id: string; preview: string; photoId?: string | null; wordless?: boolean }> => whyIds(entry)
    .map(id => {
      const row = inspirations?.find(item => item.id === id);
      return row
        ? { id, preview: row.preview, photoId: firstPhoto(row.attachments), wordless: onlyAttachments(row.preview, row.attachments) }
        : { id, preview: whyFetched.get(id)?.preview ?? '', photoId: whyFetched.get(id)?.photoId ?? null, wordless: whyFetched.get(id)?.wordless ?? false };
    })
    .filter(row => row.preview);
  const whyMissing = whyIds(lead && !standingAsAgent ? lead : null)
    .filter(id => !inspirations?.some(row => row.id === id) && !whyFetched.has(id)).join(',');
  /* EACH ONCE (code review, 2026-11-08). Keyed on the missing set alone, the
     first answer to land changed that set, the effect's cleanup abandoned
     the reads still in flight, and the next run asked for them again — a
     refetch storm. The ids already asked for are remembered instead, and
     nothing in flight is abandoned. */
  const whyAsked = useRef(new Set<string>());
  useEffect(() => {
    if (!whyMissing || offline || !inspirations) return;
    for (const id of whyMissing.split(',')) {
      if (whyAsked.current.has(id)) continue;
      whyAsked.current.add(id);
      void loadInspiration(id, memoryProfileId ?? undefined)
        /* A save read here shows as its picture too (code review,
           2026-11-12), not as "Photo". */
        .then(detail => { setWhyFetched(known => new Map(known).set(id, {
          preview: detail.preview || detail.text, photoId: firstPhoto(detail.attachments), wordless: onlyAttachments(detail.preview, detail.attachments) })); })
        .catch(() => undefined);
    }
  }, [whyMissing, offline, Boolean(inspirations), memoryProfileId]);
  /* ═══ THE LEAD: ONE SENTENCE OVER THE SAVES IT RESTS ON (founder,
     2026-12-26: "this current top of mind feels so complex and not wow")
     ═══ The server picks the two or three saves each time it serves the
     reading (`groundSaves`); here they become the bubble's save cards. The
     person's quoted words first, else the save's first line, else what a
     picture says of itself; a picture with no words is its picture. */
  /** One with no words and no picture is said by what it is (녹음, 파일), or a link by its title: never a file's name. */
  const calledBy = (attachments: Parameters<typeof leadPicture>[0]) => attachments.length ? shownPreview(locale, inspirationPreview('', [...attachments]), attachments) : '';
  const groundCards = (saves: Entry['groundSaves']): GroundSaveCard[] => (saves ?? []).map(save => {
    const picture = leadPicture(save.attachments);
    const own = (save.quote || (save.preview.trim() ? inspirationPreview(save.preview, save.attachments) : '')).split('\n')[0]!.trim();
    return { id: save.inspirationId, photoId: picture?.id ?? null,
      words: own || picture?.line || (picture ? '' : calledBy(save.attachments)), ...(own ? { theirs: true as const } : {}), ...(save.preview.trim() || picture ? {} : { kind: save.attachments[0]?.type }) };
  });
  /* ON ITS PAGE EACH IS WHOLE, WITH THE SHARED WORDS LIT (founder, 2026-12-27).
     The server's spans index the save's `preview`, so a save that carries any
     is shown by its preview and the spans go with it. */
  const pageSaves = (saves: Entry['groundSaves']): GroundSaveCard[] => groundCards(saves).map((card, at) => {
    const save = saves![at]!, lit = anyLit(save.preview, save.lit);
    /* The lit spans index `preview`, so the address beside their words is only cut from its end. */
    const bare = besideAddress(save.preview), whole = save.preview.startsWith(bare) ? bare : save.preview;
    return { ...card, words: lit ? whole : card.photoId ? card.words : (save.quote || (save.preview.trim() && inspirationPreview(save.preview, save.attachments))).trim() || card.words, savedAt: save.savedAt, ...(lit ? { lit: save.lit } : {}) };
  });
  /* The held line may be older than what was last read: the chat on it is asked of the newest read. */
  const chatOnEntryNow = (entry: Entry) => chatOnSubject(storageScope?.profileId, entry.body, notes?.find(row => row.body === entry.body)?.chatId ?? entry.chatId);
  /** What the person might ask next about a line. One written before its questions were
      still has the question that tests any thought; a line that asks is answered instead. */
  const nextAsks = (entry: Entry): readonly string[] => entry.asks ?? [];
  /** A chat on one line of the reading: the line, its saves, and what the person might ask next. */
  /** A pattern and an early guess are a sentence over saves, and a chat stands on them as one. */
  const asGuess = (entry: Entry): Guess | null => entry.from === 'signal' || entry.from === 'guess'
    ? { id: entry.id, body: entry.body, inspirationIds: entry.saveIds ?? entry.groundSaves?.map(row => row.inspirationId) ?? [] } : null;
  const aboutEntry = (entry: Entry): OpeningSelection | undefined => { const guess = asGuess(entry); return guess ? aboutHunch(guess) : { locale, text: entry.body, source: { kind: 'top_of_mind_entry', id: entry.id, why: true } }; };
  /** Whether a chat can stand on it: not on words they put right, nor on a pattern whose saves did not come. */
  const opensChat = (entry: Entry) => !entry.old && entry.from !== 'nothing' && entry.from !== 'principle' && Boolean(aboutEntry(entry));
  const chatOnEntry = (entry: Entry, saying?: string | null, another = false) => { const guess = asGuess(entry); if (guess) chatOnGuess(guess, saying, another); else chatOn({ ask: entry.body, turn: true, another,
    selection: aboutEntry(entry),
    /* The line's saves go with it, words and all, whether or not they are open here:
       home no longer draws them at rest, and the chat still stands on them (2026-12-27). */
    sources: groundCards(entry.groundSaves).map(card => ({ id: card.id, preview: card.words, photoId: card.photoId, wordless: !card.words })),
    asks: nextAsks(entry), say: saying }); };
  /** A chat on a principle they hold: its sentence, and what they might ask next. */
  const aboutPrinciple = (pr: ApiPrinciple): OpeningSelection => ({ locale, text: pr.statement, source: { kind: 'principle', id: pr.id } });
  const chatOnPrinciple = (pr: ApiPrinciple, saying?: string | null, another = false) => chatOn({ ask: pr.statement, turn: true, another,
    selection: aboutPrinciple(pr), asks: pr.asks, say: saying });
  /* ═══ A NEW CHAT OPENS ON SOMETHING WAKA BRINGS (founder, 2026-12-28: "우리
     측에서 먼저 야 이런 생각은 안 해봤지 … 정말 적극적으로 다가와야 돼") ═══ The first
     line of the reading that has its next questions and no chat yet, in
     home's order. "Another one" passes it over for this visit. A line
     whose questions are not written yet comes after those, and once every line
     has its chat, one of the person's own principles does (a different one
     each day, and each time this visit). Only with none of these is the page
     the creature and the field. A line they put right is passed over: what it
     could be asked was written for the words they crossed out. */
  /** Home's first line goes first in a chat too: it had opened on another of the reading's (2026-12-30). */
  const isLead = (row: Entry) => Boolean(lead) && sameWords(row.body, lead!.body);
  const freshEntries = () => [...(standingAsAgent ? [] : notes ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder)
    .sort((a, b) => Number(isLead(b)) - Number(isLead(a)) || Number(Boolean(b.asks?.length)) - Number(Boolean(a.asks?.length)))
    .filter(row => !row.old && !isTheSameSentence(row.body, noesNow.current) && !passedOver.current.has(row.body) && !chatOnEntryNow(row));
  /** What stands on home and is not of this reading: an earlier line, or a pattern (2026-12-29). Home said it and Chat was silent. */
  const standingEntry = () => standingAsAgent ? undefined : [lead, ...linesBehind].find(row => row?.from && opensChat(row) && !passedOver.current.has(row.body) && !isTheSameSentence(row.body, noesNow.current) && !chatOnEntryNow(row));
  const freshPrinciple = () => { if (standingAsAgent || !principles.length) return undefined;
    const from = Math.floor(Date.now() / 86_400_000) % principles.length;
    return [...principles.slice(from), ...principles.slice(0, from)].find(row => holdsStill(row) && !passedOver.current.has(row.id)); };
  const openNewChat = (another = false) => {
    /* WORDS LEFT UNSENT COME FIRST (2026-12-28): the phone closed the app and home
       is where it opens again. The chat they were in, on the thought they answer. */
    const left = another || !conversationScope ? null : leftUnsent(conversationScope, undefined, undefined, true);
    if (left && !left.journal.startsWith('new:')) { openTalk(left.journal); return; }
    /* THAT DAY AND THE NEXT, NOTHING IS BROUGHT (`lib/still-days`): WAKA is there, and they may say
       anything. Words they left in an empty chat are still in it; the ones under a thought wait with it. */
    if (stillDays || !standingAsAgent && stillUnheard(storageScope)) { if (left && !/^new:[0-9a-f-]{36}$/i.test(left.journal) && left.value.opening?.kind !== 'source') openTalk(null); else chatOn({ empty: true }); return; }
    /* a line or a principle still standing opens as its own press opens it, so a
       reading proved again since does not turn it away */
    const from = left?.value.opening?.kind === 'source' ? left.value.opening.source : null;
    const line = from?.kind === 'top_of_mind_entry' ? notes?.find(row => row.id === from.id) : undefined;
    if (line && !line.old && left!.journal === openingJournalNow({ locale, text: '', source: { kind: 'top_of_mind_entry', id: line.id, why: true } })) { chatOnEntry(line); return; }
    const held = from?.kind === 'principle' ? principles.find(row => row.id === from.id) : undefined;
    if (held && left!.journal === openingJournalNow({ locale, text: '', source: { kind: 'principle', id: held.id } })) { chatOnPrinciple(held); return; }
    if (left) { const about = /^new:([0-9a-f-]{36})$/i.exec(left.journal)?.[1]; openTalk(null, about ?? null); return; }
    const could = offline ? [] : [...freshEntries(), standingEntry()].filter((row): row is Entry => Boolean(row)), next = could.find(isLead) ?? could[0];
    const said = !offline && lead?.from === 'principle' && !next?.pinned ? principles.find(row => row.id === lead.id && row.asks?.length && holdsStill(row) && !passedOver.current.has(row.id)) : undefined;
    if (said) { passedOver.current.add(said.id); chatOnPrinciple(said); return; }
    if (next) { chatOnEntry(next, undefined, true); return; }
    /* Before there is a reading, the early guess is what WAKA brings. */
    if (!offline && !standingAsAgent && !lead && hunch && !hunchChat && !isTheSameSentence(hunch.body, noesNow.current) && !passedOver.current.has(hunch.body)) { chatOnGuess(hunch, undefined, true); return; }
    /* NOTHING FRESH: the talk they were in, asked about and never quoted (2026-12-29).
       Before a principle, which comes every day. Answered with 새 대화 it is not
       asked again this visit. */
    if (!offline && !another && lastTalk && !passedOver.current.has(lastTalk.id)) {
      const when = talkedWhen(lastTalk.at);
      chatOn({ empty: true, greets: { line: when === 'today' ? 'worldTalkGoOnToday' : when === 'yesterday' ? 'worldTalkGoOnYesterday' : 'worldTalkGoOnBefore', talk: lastTalk.id } }); return;
    }
    const own = offline ? undefined : freshPrinciple();
    if (own) { passedOver.current.add(own.id); if (own.asks?.length) chatOnPrinciple(own); else chatOn({}, own.id); return; }
    /* Saves, no thought from them yet and no talk before: WAKA says that it has none, and
       hands it over. Not where an earlier talk stands and is not asked about: it may be a hard one. Nor after
       something hard they saved: the chat opens silent, and once that week is over with nothing ordinary saved it says hello and asks nothing. */
    if (!offline && !standingAsAgent && !earlierChat && !notes?.length && !lead && !hunch && inspirations?.length && (mayAskForMore || onlyGreets)) { chatOn({ empty: true, greets: { line: onlyGreets ? 'worldTalkHello' : 'worldTalkNothingYet' } }); return; }
    if (another) chatOn({ empty: true }); else openTalk(null); };
  /** The answers to "이어서 할까요?". That very chat, or what a new one brings today. */
  const greetsWith = (greets: { line: MessageKey; talk?: string } | undefined) => greets && { line: say(greets.line),
    ...(greets.talk ? { ways: [
      { word: say('worldTalkGoOn'), go: () => { chatOpener.current = null; viewNavigationRef.current.write({ ...EMPTY_VIEW, wallId: viewNavigationRef.current.view?.wallId ?? null, conversationId: greets.talk! }, { replace: true }); } },
      { word: say('worldTalkNew'), go: () => { passedOver.current.add(greets.talk!); openNewChat(true); } },
    ] } : {}) };
  /* HOW THEIR THOUGHTS CHANGED (`components/PastThoughts`), read once home has stood
     for a moment, so its first load waits for nothing and the way in is there when a
     line's page opens. */
  const past = usePastThoughts(offline || standingAsAgent ? null : storageScope?.profileId ?? null, topOfMind?.id ?? (phase === 'ready' ? 'none' : null),
    viewNavigation.view?.open === 'past' ? 'now' : leadSaid !== null && !leadAway ? 'soon' : null);
  pastAgain.current = past.again;
  /* Two days on, what their words waited for (`fieldWaits`) can have given its place to another: a line is found among the earlier
     ones, a guess among those that still hold. The device keeps no sentence, so one that is gone altogether is not brought back. */
  useEffect(() => {
    if (fieldWaits || offline || standingAsAgent || notGone || notQuite || hunchStep) return;
    const waits = (about: string, id: string) => { const left = readTyped(storageScope, about); return left?.unsent && !thinking.some(one => one.asked.entryId === id) ? left.text : undefined; };
    const row = notes && past.thoughts.find(row => !row.theirs && !notes.some(one => one.id === row.id) && waits(`line:${row.id}`, row.id));
    const guess = row ? undefined : heardHunch && [heardHunch, ...(heardHunch.others ?? [])].find(one => one.id !== hunch?.id && !one.old && waits(guessKey(one.body), one.id));
    if (row) setNotGone({ profile: storageScope?.profileId, asked: { entryId: row.id, old: row.text, phase: 'asking', typed: waits(`line:${row.id}`, row.id) } });
    else if (guess) setNotGone({ profile: storageScope?.profileId, asked: { ...ofGuess(guess.id, guess.body), typed: waits(guessKey(guess.body), guess.id) } });
  }, [past.thoughts, notes, heardHunch, hunch, notGone, notQuite, hunchStep, thinking, fieldWaits, offline, standingAsAgent, storageScope]);
  /* Its address, with nothing before what stands now: there is no such page. */
  const nothingPast = viewNavigation.view?.open === 'past' && past.state === 'read' && past.thoughts.length < 2;
  useEffect(() => { if (nothingPast) viewNavigationRef.current.closeToHome(); }, [nothingPast]);
  const leadGlows = useLeadGlow(storageScope?.profileId ?? null, leadSaid && !standingAsAgent ? leadSaid.body : null, !leadAway && !hereAlone);
  const lineOpened = useLineMet(offline || standingAsAgent || !topOfMind?.lineReports ? null : storageScope?.profileId ?? null,
    /* The server keeps this of a line of the reading; a pattern's id is not one. */
    lead?.from ? null : lead, !leadAway && !hereAlone);
  /* Whichever dot asks it: only a question that was really in front of them may come back (`line-met`). */
  const questionSaid = lineBehind ?? (companionPrompt === 'reading' ? lead : null);
  useQuestionShown(offline || standingAsAgent || !topOfMind?.questionReports ? null : storageScope?.profileId ?? null,
    questionSaid && (!questionSaid.from || questionSaid.from === 'earlier') ? questionSaid : null, lineBehind ? bubbleFree && atNowView : leadSaid !== null && !leadAway && !hereAlone);
  const monthsSaid = companionPrompt === 'months' && bubbleFree && atNowView ? monthsAsked?.id ?? null : null;
  useEffect(() => monthsSaid ? whenInFront(LINE_MET_MS, () => { void markAskedSaid(monthsSaid).catch(() => { /* it is said again next time */ }); }) : undefined, [monthsSaid]);
  useAllRead(offline || standingAsAgent || leadAway || !topOfMind?.allReadReports ? null : storageScope?.profileId ?? null, topOfMind?.id ?? null, allRead === true, dayKey(Date.now()));
  /** An early guess stands alone too; a press on it opens its saves in place (2026-12-27). */
  const openGroundSave = (id: string) => { const nav = viewNavigationRef.current;
    carryToSave(id, () => nav.write({ ...(nav.view ?? EMPTY_VIEW), open: 'saves', line: null, note: id, compose: false, conversationId: null })); };
  /* AN EARLY GUESS RESTS ON SAVES TOO: the one or two the hunch names, from
     the saves already on this page. */
  const guessGrounds = (ids: readonly string[]): GroundSaveCard[] => ids.flatMap(id => {
    const row = inspirations?.find(item => item.id === id);
    if (!row) return [];
    const picture = leadPicture(row.attachments);
    return [{ id, savedAt: new Date(row.capturedMs).toISOString(), photoId: picture?.id ?? null,
      words: onlyAttachments(row.preview, row.attachments) ? picture?.line ?? (picture ? '' : shownPreview(locale, row.preview, row.attachments)) : row.preview.split('\n')[0]!.trim() }];
  })
    .slice(0, 2);
  const hunchGrounds = guessGrounds(hunch?.inspirationIds ?? []);
  const makeWay = useCallback((need: number | null, stay?: boolean) => simApiRef.current?.makeWay(need, stay), []);
  /* Settings stands over home in its own box: what is under it is not there to
     be read or reached (2026-12-29). */
  const [settingsUp, setSettingsUp] = useState(false);
  /* THE EARLY GUESS LEADS ON AS A LINE OF THE READING DOES (2026-12-28): it had
     asked for a "Yes" and gave nothing back. */
  const hunchChat = hunch ? chatOnSubject(storageScope?.profileId, hunch.body, hunch.chatId) : null;
  type Guess = Pick<ApiHunch, 'id' | 'body' | 'inspirationIds' | 'asks'>;
  const aboutHunch = (guess: Guess): OpeningSelection | undefined => guess.inspirationIds[0] ? { locale, text: guess.body, source: { kind: 'inspiration', id: guess.inspirationIds[0], hunch: guess.id } } : undefined;
  /** On the guess, or on a pattern said first: neither is a line of a reading, and each opens on its own words. */
  const chatOnGuess = (guess: Guess, saying?: string | null, another = false) => chatOn({ ask: guess.body, turn: true, another,
    selection: aboutHunch(guess),
    sources: guessGrounds(guess.inspirationIds).map(card => ({ id: card.id, preview: card.words, photoId: card.photoId, wordless: !card.words })), asks: guess.asks, say: saying });
  /* A SAVE UNDER A PRINCIPLE THAT HAS NO WORDS OF ITS OWN (2026-12-27): its
     picture, or what a link calls itself, from the saves already on this
     page; the server sends only words. Unknown here, it is left out. */
  const principleSaveCard = (id: string) => {
    const row = inspirations?.find(item => item.id === id);
    if (!row) return null;
    const picture = leadPicture(row.attachments);
    return { photoId: picture?.id ?? null, words: picture?.line ?? (picture ? '' : calledBy(row.attachments)), attachments: row.attachments, kind: picture ? undefined : row.attachments[0]?.type };
  };
  /* ═══ A HELD PRINCIPLE, OPENED WHERE IT STANDS (2026-12-28) ═══════════
     What the Principles page draws inside a card: the sentence as a field
     while it is being corrected, and what is under an open one. A press on
     a card used to leave the page for a second list of the same sentences
     on another ground (docs/six-laws.md). `above` and `below` are the cards
     beside it on the page, which is what the arrows move it past. */
  const dropPDraft = () => { if (pDraft) forgetPrinciplePress(pDraft.id); if (pDraft) keepTyped(storageScope, `principle:${pDraft.id}`, null); setPDraft(null); setPLeaving(false); };
  const writePDraft = (next: { id: string; text: string; over: string }) => { forgetPrinciplePress(next.id); setPDraft(next); keepTyped(storageScope, `principle:${next.id}`, next); };
  /** "<" and Escape while one is being edited: out of the edit, and with words typed it asks. */
  const leavePDraft = () => {
    if (pBusy) return;
    const was = principles.find(row => row.id === pDraft?.id);
    if (pDraft && was && (pDraft.text !== was.statement || pDraft.over !== (was.chosenOverByOwner ? was.chosenOver ?? "" : ""))) setPLeaving(true); else dropPDraft();
  };
  const principleSaid = (pr: ApiPrinciple) => {
    const out = principleCohort.said(pr.id), words = pSays[pr.id] || (out ? say(out) : "");
    return words ? <span className="jar-principle-ask" role="status" data-principle-said>{words}</span> : null;
  };
  const editPrinciple = (pr: ApiPrinciple) => pDraft?.id !== pr.id ? null : (
    <>
      <textarea
        className="jar-ground-edit"
        aria-label={say("worldPrincipleInYourWords")}
        value={pDraft.text}
        /* As tall as its words (2026-12-27): two rows cut a three-line principle as it opened. */
        ref={node => { if (node) { node.style.height = 'auto'; node.style.height = `${node.scrollHeight}px`; } }}
        rows={1}
        autoFocus
        readOnly={pBusy}
        dir="auto"
        onChange={(e) =>
          writePDraft({ id: pr.id, text: e.target.value, over: pDraft.over })
        }
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault(); e.stopPropagation();
            leavePDraft();
          }
        }}
      />
      {/* ONE QUIET LINE, THEIRS TO FILL OR LEAVE (phase 4):
          what these words win over. Never required,
          never checked, never filled by WAKA. */}
      <input type="text" className="jar-ground-edit jar-principle-over" data-principle-over="1" maxLength={PRINCIPLE_OVER_MAX}
        aria-label={say("principleOverAsk")} placeholder={say("principleOverAsk")} value={pDraft.over} autoComplete="off" readOnly={pBusy}
        onChange={(e) => writePDraft({ id: pr.id, text: pDraft.text, over: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); leavePDraft(); }
          else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); savePrinciple(); }
        }} />
      {principleSaid(pr)}
      {principleWay(pr.id)}
      {/* The way out of the sentence itself ("Not my principle", Remove) is
          behind the page's ⋯ with every other act (`principleLine`). */}
      {pLeaving ? <span role="alert" className="jar-ask jar-principle-actions">
        <span className="jar-principle-ask">{say("worldReadingDiscardConfirm")}</span>
        <button type="button" onClick={() => setPLeaving(false)}>{say("worldReadingKeepEditing")}</button>
        <button type="button" className="jar-principle-quiet" onClick={dropPDraft}>{say("worldReadingDiscard")}</button>
      </span> : <span className="jar-ask jar-principle-actions">
        <button type="button" disabled={pBusy} onClick={savePrinciple}>
          {pBusy ? say("worldSaving") : say("worldSave")}
        </button>
        <button type="button" className="jar-principle-quiet" onClick={dropPDraft}>
          {say("worldLeaveIt")}
        </button>
      </span>}
    </>
  );
  /** The held principles this one conflicts with, whichever of the two the server wrote it on. */
  const againstPrinciples = (pr: ApiPrinciple) => pr.state !== "contested" ? []
    : principles.filter(row => row.id !== pr.id && (row.id === pr.conflictsWithId || row.conflictsWithId === pr.id));
  /** Opened over this one, at the same kind of address, so "<" comes back to it. */
  const openOtherPrinciple = (other: ApiPrinciple) => {
    if (!pick) { openLine(principleLine(other)); return; }
    lineArrives.current = true;
    viewNavigation.write({ ...EMPTY_VIEW, wallId: atWall.kind === "agent" ? atWall.id : null, principleId: other.id });
  };
  /** The quiet facts under an opened principle. */
  const principleFacts = (pr: ApiPrinciple) => (
    <>
      {/* WHAT THEY SAID IT WINS OVER, in their words, under
          their sentence. Only theirs: a grounded option
          is already in the sentence WAKA wrote. */}
      {pr.chosenOverByOwner && pr.chosenOver
        ? <span className="jar-principle-over" data-principle-over-line="1">{formatMessage(locale, "principleOverLine", { option: pr.chosenOver })}</span> : null}
      {pr.state === "contested" && (pr.disputeId || againstPrinciples(pr).length) ? (
        /* An unarbitrated conflict, one layer up — the
           same truth #307 gave signals: the record holds
           a dispute, so the page must not read settled.
           Rank decides meanwhile; your verbs settle it. */
        <div className="jar-principle-verdict">
          {pr.disputeId ? <><span className="jar-values-sub">{say("worldPrincipleDisputed")}</span><button type="button" className="jar-principle-restore" disabled={pBusy}
            onClick={() => disputeThisPrinciple(pr.id, pr.disputeId!)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M8 6 4 10l4 4M4 10h10a5 5 0 0 1 0 10" />
            </svg>
            {say("worldPrincipleKeep")}
          </button></> : null}
          {/* WITH WHICH (2026-12-29): it said that principles conflict and never which, so
              there was nothing to weigh. The other one is said, and opens on its own
              inspirations. Neither is called the right one. One that is gone names nothing. */}
          {againstPrinciples(pr).map(other => <span key={other.id} className="jar-principle-other">
            <span className="jar-values-sub">{say("worldPrincipleAgainst")}</span>
            <button type="button" className="waka-line-ask" data-principle-against={other.id} lang={textLang(other.statement)}
              onClick={() => openOtherPrinciple(other)}>{other.statement}</button>
          </span>)}
        </div>
      ) : pr.state === "aspirational" && !pr.unsupported ? (
        /* The one distinction worth carrying up here:
           declared-but-not-yet-demonstrated is a
           different claim from earned, and the canon
           already has the word for it. */
        <p className="jar-values-sub" data-state-of>{say("worldAspirational")}</p>
      ) : pr.locked ? (
        /* Your words, not the machine's — the same quiet
           mark the board gives a sentence the person took
           into their own hand. */
        <p className="jar-values-sub" data-state-of>{say("worldWrittenByHand")}</p>
      ) : null}
      {/* PUBLIC OR PRIVATE, UNDER THE SENTENCE: what is so now, in a word
          (`PublicWord`), there only for a student whose program has the
          door, on their own wall. Pressed, it asks first where the page's
          question stands; public, one press takes it back. */}
      {pPutting !== pr.id && atWall.kind === "self" && principleCohort.available && !offline && pr.state !== "contested" && pr.statementRevision ? (
        principleCohort.isIn(pr.id)
          ? <PublicWord on locale={locale} who={say("principlePublicWho")} data-principle-cohort="out" disabled={pBusy} onPress={() => {
              /* Kept on the device, so nothing pressed next can lose it. A share of it still waiting is over. */
              forgetPrinciplePress(pr.id);
              void principleCohort.takeOut(pr.id).catch(() => undefined);
            }} />
          : <PublicWord on={false} locale={locale} data-principle-cohort="in" disabled={pBusy} onPress={() => { setPGoing(null); setPPutting(pr.id); }} />
      ) : null}
      {pPutting !== pr.id && pGoing !== pr.id ? principleSaid(pr) : null}
      {/* WHO CHOSE THE SAME WAY (phase 6): under a principle of
          mine that is in the cohort, the few classmates whose
          own shared principle chooses the same way, each by
          name in their own light. Names, never a count;
          nothing at all when nobody. */}
      {atWall.kind === "self" && principleCohort.sameWay(pr.id).length ? (
        <div className="jar-values-sub jar-principle-same" data-principle-same-way="1">
          <span>{say("principleSameWay")}</span>
          <ul className="waka-who-else">
            {principleCohort.sameWay(pr.id).map((person) => (
              <li key={person.profileId} className="waka-who-else-name" lang={textLang(person.name)} style={{ ["--who-hue" as string]: String(person.hue) }}>{person.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {pr.unsupported ? <p className="jar-values-sub">{say("worldPrincipleSupportChanged")}</p> : null}
      {/* Not over the memos themselves: it said that what it came from was still being looked at, above them. */}
      {!pr.unsupported && pr.supportChanged && !principleSaves(pr, principleSaveCard).length ? <p className="jar-values-sub">{say("worldPrincipleSupportUnconfirmed")}</p> : null}
    </>
  );
  /* ═══ AN OPENED PRINCIPLE IS THE PAGE EVERY LINE OPENS (founder,
     2026-12-28, of the card that opened into more cards: "too ugly") ═══
     Its statement first, lit; what it stands on under it; one ask; and every
     act behind the ⋯. `beside`: the ones above and below it in the list, when
     it was opened from there. */
  /** Its one way on: the chat that stands on it, else their next question about
      it, which a press answers at once. None written yet: WAKA asks, as before. */
  const principleAsk = (pr: ApiPrinciple): LineContent["ask"] => {
    const chat = chatOnSubject(storageScope?.profileId, pr.id, pr.chatId);
    if (chat) return goOn(chat);
    return askUnder(pr.statement, pr.asks, next => chatOnPrinciple(pr, next), aboutPrinciple(pr)) ?? { label: say("worldPrincipleTalk"), run: () => chatOn({}, pr.id) };
  };
  /** Where a yes leads: the day of theirs that went another way, else the principle's one way on. */
  const afterYes = (asked: ApiPrinciple): PrincipleOnward | null => {
    if (offline) return null;
    const pr = principleRows.find(row => row.id === asked.id) ?? asked, against = strainingSave(pr, principleSaves(pr, principleSaveCard));
    if (against) return { of: say("worldPrincipleAnotherWay"), says: against.words, row: { label: say("worldPrincipleSideBySide"), run: () => openLine(principleLine(pr)) } };
    /* In the bubble the question is what is said, so what is pressed under WAKA says what a press gives. */
    const next = principleAsk(pr)!, theirs = chatOnSubject(storageScope?.profileId, pr.id, pr.chatId) ? null : askBeyond(pr.statement, pr.asks);
    return { says: theirs ?? pr.statement, row: { label: theirs ? say("worldAskHear") : next.label, chat: true, run: next.run } };
  };
  const principleLine = (pr: ApiPrinciple, beside?: { above?: string; below?: string }): LineContent => {
    const move = (past: string) => { movePrinciple(pr.id, past); viewNavigation.closePrinciple(); };
    const answers = principleAnswers(pr), all = principleSaves(pr, principleSaveCard), against = strainingSave(pr, all);
    return { id: pr.id, of: say('kindPrinciple'), line: pr.statement, first: true, saves: inOrder(all.filter(save => save !== against)),
      ...(against ? { against: { title: say("worldPrincipleAnotherWay"), save: against } } : {}),
      /* Only while home is saying it: a picture is of home. */
      share: !offline && companionPrompt === 'principles' && todaysPrinciple?.id === pr.id ? sendHome : undefined,
      facts: principleFacts(pr), way: principleWay(pr.id), field: editPrinciple(pr) ?? undefined,
      after: answers.length ? <ReviewEvidence rows={answers} locale={locale} /> : undefined,
      ask: storageScope && !offline ? principleAsk(pr) : undefined,
      confirm: pGoing === pr.id ? <>
        {/* ASKED IN PLACE: the question, Cancel, then the verb (the one
            destructive pattern for what cannot be undone). */}
        <span className="jar-principle-ask">{say("worldPrincipleRemoveQuestion")}</span>
        {principleSaid(pr)}
        <span className="jar-ask jar-principle-actions">
          <button type="button" className="jar-principle-quiet" onClick={() => { forgetPrinciplePress(pr.id); setPGoing(null); }}>{say("worldCancel")}</button>
          <button type="button" disabled={pBusy} onClick={() => removePrinciple(pr.id)}>{pBusy ? say("worldWithdrawing") : say("worldYesWithdrawIt")}</button>
        </span>
      </> : pPutting === pr.id ? <>
        {/* PUTTING IT IN THE COHORT IS ASKED IN PLACE, FOR THIS SENTENCE
            (phase 5): what will be seen and by whom, Cancel, then the verb. */}
        <span className="jar-principle-ask" data-principle-cohort-ask="1">{say("principleCohortAsk")}</span>
        {principleSaid(pr)}
        <span className="jar-ask jar-principle-actions">
          <button type="button" className="jar-principle-quiet" onClick={() => { forgetPrinciplePress(pr.id); setPPutting(null); }}>{say("worldCancel")}</button>
          <button type="button" disabled={pBusy} data-principle-cohort="yes" onClick={() => {
            actOnPrinciple(pr.id, () => principleCohort.putIn(pr.id, pr.statementRevision ?? "", locale).then(() => setPPutting(null)), say("worldNotSaved"));
          }}>{say("publicYes")}</button>
        </span>
      </> : undefined,
      acts: [
        { label: say("worldPrincipleEdit"), run: () => { setPGoing(null); setPPutting(null); const left = readTyped(storageScope, `principle:${pr.id}`); if (left) hearPrinciple(pr.id, left.text, left.over ?? ''); setPDraft({ id: pr.id, text: left?.text ?? pr.statement, over: left?.over ?? (pr.chosenOverByOwner ? pr.chosenOver ?? "" : "") }); } },
        /* ONLY A STEP THAT GOES SOMEWHERE (Law 4): the first has no way up,
           the last no way down. Moved, the list is where it shows. */
        ...(beside?.above ? [{ label: say("worldMattersMore"), disabled: pBusy, run: () => move(beside.above!) }] : []),
        ...(beside?.below ? [{ label: say("worldMattersLess"), disabled: pBusy, run: () => move(beside.below!) }] : []),
        ...(atWall.kind === "agent" && storageScope && !offline ? [{ label: say("worldSharePrinciple"), run: () => viewNavigation.write({ ...EMPTY_VIEW, wallId: atWall.id, principleId: pr.id, sharePrinciple: true }) }] : []),
        /* WHOSE SENTENCE IT IS DECIDES WHICH WAY OUT IT HAS (2026-08-26): you
           ANSWER what the machine claims (`origin: minted`, and fading never
           deletes), and you WITHDRAW what you said yourself (`declared`). */
        ...(pr.origin !== "minted" ? [{ label: say("worldWithdraw"), run: () => { setPPutting(null); setPGoing(pr.id); } }]
          : pr.disputeId ? [] : [{ label: say("worldNotMine"), disabled: pBusy, run: () => disputeThisPrinciple(pr.id, undefined, pr.statementRevision) }]),
      ] };
  };
  /* ═══ WHERE A LINE CAME FROM IS A PAGE (founder, 2026-12-28: "it should
     open up a page just to show it ... too much going on") ═══ What each of
     home's lines puts on it (`LinePage`). The bubble says the line and has one
     row, which opens this; an address of its own, so an inspiration opened
     from it comes back to it. */
  const inOrder = (saves: GroundSaveCard[]) => [...saves].sort((a, b) => Date.parse(a.savedAt ?? '') - Date.parse(b.savedAt ?? '') || 0);
  const backHomeTo = (then: () => void) => () => { closePage(); then(); };
  /** Home as a picture, from the page of what it says. None while home says none of it (`stillDays`): it would show whoever
      it is sent to that WAKA only says it is here. */
  const sendHome = stillDays ? undefined : backHomeTo(() => setPicturing(true));
  const goOn = (chat: string) => ({ label: say('worldKeepTalking'), run: () => { chatSwap.current = false; openTalk(chat); } });
  /** The page's one question: the first of theirs that is not the line said
      again (`askBeyond`), else the plain offer, which says nothing for them: they
      never saw a question, so WAKA goes on from its line (2026-12-28; it had
      sent the hidden one as theirs). Either way it opens the chat. */
  const askUnder = (line: string, asks: readonly string[] | null | undefined, run: (say: string | null) => void, about?: OpeningSelection) => {
    const beyond = askBeyond(line, asks);
    return asks?.length ? { label: beyond ?? say('worldLineMore'), run: () => run(beyond), about } : undefined;
  };
  /** "Not quite" about what WAKA said of an inspiration: asked on home, as it is for a line. */
  const notQuiteOf = (of: 'save' | 'pair', save: string, line: string) => backHomeTo(() => { const about = `${of}:${save}`; setCharSay(''); setNotQuite({ entryId: save, save, about, old: line, phase: 'asking', typed: readTyped(storageScope, about)?.text, pressed: true }); });
  const wrong = (save: string, line: string | null): LineContent['acts'] => line && storageScope && !offline && !standingAsAgent && !saysHere
    ? [{ first: true, label: say('worldReadingNotQuite'), run: notQuiteOf('pair', save, line) }] : undefined;
  /** What a press on a line's row GIVES (founder, 2026-12-28: "저걸 왜 눌러야
      되는지 사실 감이 안 잡히거든"): never a sentence that could be another line. */
  const pageRow = (page: LineContent): BubbleRow | undefined => page.saves.length || page.ask || page.acts?.length || page.share
    ? { at: page.saves.length ? 'from' : 'words', label: say(page.saves.length ? 'worldLineOpens' : page.ask ? 'worldLineMore' : 'worldOpenRestored'), run: () => openLine(page) } : undefined;
  /** A pattern's own saves when the server did not send them: those already on this page. */
  const signalSaves = (id: string): GroundSaveCard[] => (signals?.find(row => row.id === id)?.inspirationIds ?? []).flatMap(save => {
    const row = inspirations?.find(item => item.id === save), picture = row && leadPicture(row.attachments);
    return row ? [{ id: save, savedAt: new Date(row.capturedMs).toISOString(), photoId: picture?.id ?? null,
      words: onlyAttachments(row.preview, row.attachments) ? picture?.line ?? (picture ? '' : shownPreview(locale, row.preview, row.attachments)) : row.preview.trim() }] : [];
  }).slice(0, 3);
  /** The way to what was on their mind before; none while there is nothing to go back to, or where they came from it. */
  const openPast = () => viewNavigation.write({ ...EMPTY_VIEW, open: 'past' });
  const toPast = past.thoughts.length > 1 && !viewNavigation.overPast ? { label: say('pastOpens'), run: openPast } : undefined;
  const feltAt = (one: ApiPastThought) => one.theirs ? null : feltHere.of(one.text, one.reaction ? { kind: one.reaction, at: one.at, days: [], ...(one.reactionTo ? { to: one.reactionTo } : {}) } : null);
  /** A thought of before, as the page every line has: what it came from, and a chat on it.
      No share yet: a picture is of home (`HomePicture`), and home says today's line. */
  const pastLine = (one: ApiPastThought): LineContent => {
    const entry = { id: one.id, body: one.text, asks: [], chatId: null, groundSaves: one.groundSaves } as unknown as Entry, chat = chatOnEntryNow(entry);
    return { id: one.id, of: dateWords(Date.parse(one.at), Date.now(), locale), line: one.text, common: one.inCommon, saves: inOrder(pageSaves(one.groundSaves)),
      acts: !unheard && feltAt(one) ? [{ label: say('feelRemove'), run: () => { feltHere.give({ id: one.id, body: one.text }, null); backPage(); } }] : undefined,
      ask: offline || one.theirs ? undefined : chat ? goOn(chat) : stillDays ? undefined : askUnder(one.text, [one.text], words => chatOnEntry(entry, words), aboutEntry(entry)) };
  };
  const entryLine = (entry: Entry): LineContent => {
    const chat = chatOnEntryNow(entry);
    /* THEIR WORDS WHERE THEY PUT IT RIGHT (first-week audit, 2026-12-28): the
       next questions were written for the line they crossed out, so none is
       offered, and their own words are changed by Edit, not by Not quite. */
    return { id: entry.id, of: say(entry.id === lead?.id ? 'worldTopOfMind' : entry.old ? 'kindAlso' : KIND_OF[lineKind(entry.body)]), line: entry.body, old: entry.old, common: stillDays ? null : entry.inCommon, saves: inOrder(entry.from === 'guess' ? guessGrounds(entry.saveIds ?? []) : entry.from === 'signal' && !entry.groundSaves ? signalSaves(entry.id) : pageSaves(entry.groundSaves)),
      /* ALWAYS ONE WAY ON (2026-12-29): a line with no question written for it, an earlier one or a
         pattern had only the way back. */
      ask: offline ? undefined : chat ? goOn(chat) : stillDays || !opensChat(entry) ? undefined : asksOrOffers(entry.body) ? { label: say('worldLineAnswer'), run: () => chatOnEntry(entry), about: aboutEntry(entry) } : askUnder(entry.body, nextAsks(entry).length ? nextAsks(entry) : [entry.body], next => chatOnEntry(entry, next), aboutEntry(entry)),
      aside: toPast,
      ...(storageScope && !offline ? { /* A question is to be answered and not shown. */ share: lineKind(entry.body) === 'asks' ? undefined : sendHome,
        /* Neither a pattern nor a line of an earlier reading has wording in this one to rewrite. "Not quite" corrects
           the pattern itself, or that line where it stands, and a new reading is asked for. */
        ...(entry.from ? {} : { edit: { profileId: storageScope.profileId, onWords: hearTyped, onMutation: beginReadingMutation, onUpdated: () => verifyReadingRef.current(true) } }),
        acts: [
          /* The guess is long past being put right: "no" is how it goes. A line of this reading has Edit, in its own bubble with
             its saves beside it: two ways to correct one line were one too many (2026-12-31). */
          ...(entry.old || !entry.from || entry.from === 'guess' ? [] : [{ first: true, label: say('worldReadingNotQuite'), run: backHomeTo(() => setNotQuite({ entryId: entry.id, ...(entry.from === 'signal' ? { signal: true as const } : {}), old: entry.body, phase: 'asking' })) }]),
          ...(WAKA_CARD_OPEN && atWall.kind === 'self' ? [{ label: say('handCardOpen'), run: () => navigate(WAKA_CARD_PATH) }] : []),
        ] } : {}) };
  };
  /** The old question, what they saved since, and what the one says of the other. */
  const monthsLine = (told: ApiAsked): LineContent => {
    const at = told.save.words.indexOf(told.span), about = `asked:${told.id}`, chat = chatOnSubject(storageScope?.profileId, told.save.id);
    return { id: told.id, of: formatMessage(locale, 'worldAskedIn', { month: monthName(Date.parse(told.askedAt), locale) }), line: told.closer ?? told.sentence, old: told.closer ? told.sentence : undefined,
      asked: { when: formatMessage(locale, 'worldAskedThen', { month: monthName(Date.parse(told.askedAt), locale) }), question: told.question },
      saves: [{ ...told.save, lit: at < 0 ? undefined : [{ start: at, end: at + told.span.length, text: told.span }] }],
      ask: offline || told.closer ? undefined : chat ? goOn(chat) : askUnder(told.sentence, told.next ? [told.next] : null, next => chatOn({ ask: told.sentence, turn: true, quote: told.save.words, inspirationId: told.save.id, say: next,
        selection: { locale, text: told.sentence, source: { kind: 'inspiration', id: told.save.id, asked: true } } })),
      share: offline ? undefined : sendHome, acts: offline || told.closer ? [] : [{ first: true, label: say('worldReadingNotQuite'), run: backHomeTo(() => { setCharSay('');
        setNotQuite({ entryId: told.id, save: told.save.id, asked: told.id, about, old: told.sentence, phase: 'asking', typed: readTyped(storageScope, about)?.text, pressed: true }); }) }] };
  };
  /** The page of the first line. A principle said there is the principle, on its own page; none until they are read. */
  const leadLine = (): LineContent | null => {
    if (leadSaid?.from !== 'principle') return leadSaid ? entryLine(leadSaid) : null;
    const held = principles.find(row => row.id === leadSaid.id);
    return held ? principleLine(held) : null;
  };
  const leadPage = leadLine();
  /* THE SAME SENTENCE HAS THE SAME NAME AND THE SAME WAY ON (2026-12-30): said of one save right after it was made, and
     then as a guess, it was "저장한 걸 보고 든 생각" with 더 들어보기 one day and "아직은 짐작" with neither the next. */
  const guessLabel = (guess: ApiHunch): MessageKey => guess.old ? 'worldTopOfMind' : !guess.said ? 'worldHunchEarlyGuess' : guess.inspirationIds.length > 1 ? 'kindTwo' : 'kindFromSave';
  /** And while what fits better is written: the name it was read under. */
  const nameWhileAsked = (of: NonNullable<typeof notQuite>): string => {
    if (openedLine.current?.id === of.entryId && openedLine.current.of) return openedLine.current.of;
    if (of.asked) return monthsAsked ? monthsLine(monthsAsked).of! : say('worldTopOfMind');
    if (of.save) return say(of.about?.startsWith('save:') ? 'kindFromSave' : 'kindTwo');
    if (of.guess) return say(hunch ? guessLabel(hunch) : 'worldHunchEarlyGuess');
    const row = [lead, ...linesBehind, openedEntry.current].find(row => row?.id === of.entryId || row?.body === of.old);
    return say(!row || row.id === lead?.id ? lead?.from === 'principle' ? 'kindPrinciple' : 'worldTopOfMind' : row.old ? 'kindAlso' : KIND_OF[lineKind(row.body)]);
  };
  const guessMore = (guess: ApiHunch): BubbleRow | undefined => guess.said && !guess.old && guess.inspirationIds.length === 1 && guess.asks?.length && !offline
    ? { at: 'talk', disabled: talking, ...(hunchChat ? goOn(hunchChat) : { chat: true, label: say('worldLineMore'), run: () => chatOnGuess(guess, null) }) } : undefined;
  const guessLine = (guess: ApiHunch): LineContent => ({ id: guess.id, of: say(guessLabel(guess)), line: guess.body, old: guess.old, saves: inOrder(hunchGrounds),
    ask: offline || guess.old ? undefined : hunchChat ? goOn(hunchChat) : guessAsks(guess.body) ? { label: say('worldLineAnswer'), run: () => chatOnGuess(guess), about: aboutHunch(guess) } : askUnder(guess.body, guess.asks, next => chatOnGuess(guess, next), aboutHunch(guess)),
    share: offline ? undefined : sendHome, acts: offline || guess.old ? [] : [{ first: true, label: say('worldReadingNotQuite'), run: backHomeTo(() => setHunchStep({ phase: 'asking', old: guess.body })) }] });
  /* ═══ A SENTENCE STILL ASKED, AND WHAT IT CAME FROM (founder, 2026-12-28) ═══
     "Is this you?" and a reading in a sitting: the bubble asks and is answered,
     and this is only what it stands on, so it asks nothing and has no acts. A
     save with no words is its picture or what a link calls itself, and is left
     out when neither is known; one whose words are the sentence adds nothing. */
  const askedLine = (pr: ApiPrinciple): LineContent => ({ id: pr.id, of: say('worldPrincipleAsk'), line: pr.statement, saves: inOrder(principleSaves(pr, principleSaveCard)) });
  const claimLine = (claim: ApiClaim): LineContent => ({ id: claim.id, of: say('worldPrincipleAsk'), line: claim.statement, saves: inOrder((claim.from ?? []).flatMap(row => {
    const known = principleSaveCard(row.id), words = linkCalls(row.preview.trim(), known?.attachments) || known?.words || '', at = inspirations?.find(item => item.id === row.id)?.capturedMs;
    return (words || known?.photoId) && words !== claim.statement.trim() ? [{ id: row.id, words, photoId: known?.photoId ?? null, savedAt: at ? new Date(at).toISOString() : null }] : [];
  })) });
  /** The press on a sentence that is asked; none when nothing it stands on can be shown. */
  const pageFrom = (page: LineContent) => page.saves.length ? () => openLine(page) : undefined;
  /* ═══ ANOTHER OF THEIRS BESIDE THIS ONE (founder, 2026-12-29) ═══ On the page
     of an inspiration and the one it met, the next one it is written about
     with: this one stays where it is, the other comes. Each is an address of
     its own, so "<" goes back through them as they came, and ends where they began. */
  const besideLines = useRef(new Map<string, { root: string; page: LineContent }>());
  const withBeside = (page: LineContent, own: GroundSaveCard, root = page.id, rows = (besideOwn?.beside ?? []).filter(row => row.id !== page.id && !page.saves.some(save => save.id === row.save.id))): LineContent => {
    const [next, ...rest] = rows;
    if (!next) return page;
    return { ...page, beside: () => {
      const about: OpeningSelection = { locale, text: next.id === own.id ? own.words : next.save.words, source: { kind: 'inspiration', id: next.id, reaction: true } };
      const beside: LineContent = { id: next.id, of: say('kindTwo'), line: next.why, saidOf: next.why, saves: [next.save, { ...own, lit: next.save.ownLit }],
        ask: askUnder(next.why, next.asks, said => chatOn({ ask: next.why, turn: true, quote: about.text, inspirationId: next.id, asks: next.asks ?? undefined, say: said, selection: about }), about),
        ...(page.aside ? { aside: { label: page.aside.label, run: () => setThingShare({ kind: 'pair', saves: [own as CloseSave, next.save] }) } } : {}) };
      besideLines.current.set(next.id, { root, page: withBeside(beside, own, root, rest) });
      viewNavigationRef.current.write({ ...EMPTY_VIEW, wallId: atWall.kind === 'agent' ? atWall.id : null, open: 'line', line: next.id });
    } };
  };
  const keptLine = (): LineContent | null => {
    if (!keptLink || !visibleInspiration || !keptReaction) return null;
    const id = visibleInspiration.id, own = visibleInspiration.own.trim(), words = keptLink.own ?? inspirationPreview(own, visibleInspiration.attachments),
      /* The earlier save stands on this page itself, so its words are not said over it again. */
      said = keptLink.why || keptLink.again ? keptReaction : say(keptLink.kept ? 'worldBubblePromiseKept' : 'worldBubbleComesToMind');
    const about: OpeningSelection = { locale, text: own, source: { kind: 'inspiration', id, reaction: true } };
    const mine: GroundSaveCard = { id, words, ...(own ? { theirs: true as const } : {}), photoId: keptImageId, lit: keptLink.save.ownLit, savedAt: new Date().toISOString() };
    return withBeside({ id, of: say('kindTwo'), line: said, saves: inOrder([{ ...keptLink.save }, ...(words || keptImageId ? [mine] : [])]),
      saidOf: keptLink.why,
      ask: askUnder(said, keptAsks, next => chatOn({ ask: said, turn: true, quote: own, inspirationId: id, asks: keptAsks, say: next, selection: about }), about) }, mine);
  };
  const pairLine = (): LineContent | null => {
    if (!pairGame?.picked) return null;
    const { own, pair, asks } = pairGame.pair;
    const about: OpeningSelection = { locale, text: own.words, source: { kind: 'inspiration', id: own.id, reaction: true } };
    return withBeside({ id: own.id, of: say('kindPair'), line: pair.why, saves: inOrder([{ ...own, lit: pair.save.ownLit }, pair.save]), saidOf: pair.why,
      ask: askUnder(pair.why, asks, next => chatOn({ ask: pair.why, turn: true, quote: own.words, inspirationId: own.id, asks: asks ?? undefined, say: next, selection: about }), about),
      aside: { label: say('pairAskFriend'), run: () => setThingShare({ kind: 'pair', saves: [own, pair.save] }) } }, own);
  };
  /* WHAT WAS OPENED STAYS WHAT WAS OPENED (review, 2026-12-28): a reading
     that landed while a line's page was read put its own first line on the
     page, and Not quite, Edit and Share then acted on that one. A line of the
     reading is kept as the entry it is, and an edit made here (the same
     entry, in new words) shows here. */
  const openedLine = useRef<LineContent | null>(null);
  const openedEntry = useRef<Entry | null>(null);
  const lineArrives = useRef(false), cameFrom = useRef<DOMRect | null>(null);
  const openLine = (page: LineContent | null) => {
    if (!page) return;
    openedLine.current = page; lineArrives.current = true; cameFrom.current = bubbleNow(); besideLines.current.clear();
    openedEntry.current = [lead, ...linesBehind].find(row => row?.id === page.id) ?? null;
    if (page.id === lead?.id) lineOpened();
    if (keptLink && page.id === visibleInspiration?.id) void markLinkOpened(page.id, memoryScope?.profileId ? { profile: memoryScope.profileId } : {}).catch(() => { /* a count, never in the way */ });
    viewNavigation.write({ ...EMPTY_VIEW, wallId: atWall.kind === 'agent' ? atWall.id : null, open: 'line', line: page.id });
  };
  const lineAsked = openLineId;
  /* THEIR WORDS OVER A LINE, OR OVER WHAT A RECORDING SAYS, DID NOT GO after they had left its page (2026-12-31): said on
     the bar as a "Not quite" that did not go is, and a press on it opens the field with them. A line that says something
     else since has no such words. */
  const unsentRow = offline || fieldWaits ? undefined : [lead, ...(notes ?? [])].find(row => row && !row.from && unsentWords.includes(`reword:${lineKey(row.body)}`));
  const unsentOf = (kind: string) => offline || fieldWaits && kind !== 'people:' ? undefined : unsentWords.find(about => about.startsWith(kind))?.split(':')[1];
  const unsentHeard = unsentOf('heard:'), unsentTalk = intro.people ? unsentOf('people:') : undefined, unsentLine = intro.people ? unsentOf('peopleLine:') : undefined;
  const unsentWhy = offline || fieldWaits || harvestWhy ? undefined : unsentWords.find(about => /^why(Fixed)?:/.test(about) && !whyGoing.includes(about.split(':')[1]!));
  /* A message to somebody is one; the rest is words they put right, or wrote where nothing stood. */
  const wordsBack: { said: 'worldFixedNotSaved' | 'worldWrittenNotSaved' | 'worldConversationNotSent'; about: string; open: () => void } | undefined
    = unsentRow ? { said: 'worldFixedNotSaved', about: `reword:${lineKey(unsentRow.body)}`, open: () => { writesLine.current = unsentRow.id; openLine(entryLine(unsentRow)); } }
    : unsentHeard ? { said: 'worldFixedNotSaved', about: 'heard:', open: () => openGroundSave(unsentHeard) }
    : unsentTalk ? { said: 'worldConversationNotSent', about: 'people:', open: () => setTalkOpen(unsentTalk) }
    : unsentLine ? { said: unsentLine === lineKey('') ? 'worldWrittenNotSaved' : 'worldFixedNotSaved', about: 'peopleLine:', open: () => setMenuRound(was => ({ n: was.n + 1, startsAt: 'people' })) }
    : unsentWhy ? { said: unsentWhy[3] === 'F' ? 'worldFixedNotSaved' : 'worldWrittenNotSaved', about: unsentWhy, open: () => { setReviewing(true);
      setHarvestWhy({ candidate: { id: unsentWhy.split(':')[1]!, text: readTyped(storageScope, unsentWhy)?.over ?? '' } as ApiHarvestCandidate, busy: false, failed: false }); } } : undefined;
  /* Put away, they still wait in their field; those of the page that asks why not have none to wait in, and go, with the sentence. What a press leads to can be gone (a save deleted since), and the bar would say this for a week, over everything after it. */
  const wordsAt = wordsBack && unsentWords.find(about => about.startsWith(wordsBack.about));
  const linePage = ((): LineContent | null => {
    if (!lineAsked) return null;
    const entry = standingAsAgent ? undefined : notes?.find(row => row.id === lineAsked) ?? [lead, openedEntry.current].find(row => row?.id === lineAsked);
    if (entry && entry.from !== 'principle') { openedEntry.current = entry; return entryLine(entry); }
    const held = principles.find(row => row.id === lineAsked);
    if (held) return principleLine(held);
    const asked = askedPrinciples.find(row => row.id === lineAsked), claim = claimQueue.find(row => row.id === lineAsked);
    if (asked) return askedLine(asked);
    if (claim) return claimLine(claim);
    if (monthsAsked?.id === lineAsked) return monthsLine(monthsAsked);
    /* The guess as it stands now: a chat begun on it is gone on with, not begun again. */
    if (hunch?.id === lineAsked) return guessLine(hunch);
    const before = past.thoughts.find(row => row.id === lineAsked);
    if (before) return pastLine(before);
    /* No longer what home says: still read, and no longer corrected. What was
       said of an inspiration is kept with it, so it can be answered as long as it is read. */
    const opened = openedLine.current?.id === lineAsked ? openedLine.current : besideLines.current.get(lineAsked)?.page;
    if (!opened) return null;
    const begun = chatOnSubject(storageScope?.profileId, lineAsked);
    return { ...opened, acts: wrong(lineAsked, opened.saidOf ?? null), ...(begun ? { ask: goOn(begun) } : {}) };
  })();
  /* AN ADDRESS THAT NAMES NOTHING HERE ANY MORE goes home rather than wait on
     nothing. A pair and the moment after a save are named by an inspiration,
     and are gone with the page they were said on: home at once. So is any
     other once everything that could name it has been read. */
  /* IN DANGER, NOTHING WAKA WROTE IS OPENED BY AN ADDRESS EITHER (2026-12-31; `lib/still-days`): home, with the way to
     somebody. Heard while such a page is open, at once: help never waits. Until it is known, the page waits as it does for
     what is on it. A principle they hold, pressed among their principles, is theirs, and opens. */
  const wakaPage = viewNavigation.view?.open === 'past' || Boolean(lineAsked) && !(openedLine.current?.id === lineAsked && principles.some(row => row.id === lineAsked));
  const givesWay = wakaPage && saysHere, pageWaits = givesWay || wakaPage && stillUnknown && !offline;
  useLayoutEffect(() => { if (givesWay) viewNavigationRef.current.closeToHome(); }, [givesWay]);
  const lineLost = Boolean(lineAsked) && !linePage && phase === 'ready';
  const lineGone = lineLost && (inspirations?.some(row => row.id === lineAsked) || notes !== null && Boolean(principlesRead) && queueLoaded && (Boolean(lead) || hunchAsked || !hunchProfile));
  useEffect(() => {
    if (!lineLost) return;
    if (lineGone) { viewNavigationRef.current.closeToHome(); return; }
    const timer = window.setTimeout(() => viewNavigationRef.current.closeToHome(), 4_000);
    return () => window.clearTimeout(timer);
  }, [lineLost, lineGone]);
  /* The one `/principles/:id` names, among what is held; one still being
     asked ("Is this you?") is asked on the page under it instead. */
  const openPrinciple = ((): LineContent | null => {
    if (!pick || !principlesRead || !storageScope) return null;
    const asked = atWall.kind === 'agent' ? null : principleQuestion(principleRows, memoryProfileId);
    const order = principles.filter(row => row.id !== asked?.id).sort((a, b) => a.rank - b.rank), at = order.findIndex(row => row.id === pick);
    return at < 0 ? null : principleLine(order[at]!, { above: order[at - 1]?.id, below: at < 2 ? order[at + 1]?.id : undefined });
  })();
  /* WHAT ITS QUESTION STANDS ON IS BOUND WHILE THE PAGE IS READ (2026-12-28), so
     a press on it sends at once. A read of what is already theirs, once a page. */
  const askAbout = (openPrinciple ?? linePage)?.ask?.about, askAboutKey = askAbout ? JSON.stringify(askAbout) : '';
  useEffect(() => { if (askAboutKey && storageScope && !offline) askAhead(storageScope.profileId, JSON.parse(askAboutKey) as OpeningSelection); }, [askAboutKey, storageScope?.profileId, offline]);
  const leavePrinciple = () => {
    if (pDraft) { leavePDraft(); return; }
    if (!viewNavigation.closePrinciple()) closePage();
  };
  /** Offered wherever a thought stands in the bubble, offline too: it is made here and goes nowhere by itself. */
  /** Today's one thing, under a thought they pressed 🔥 on today: the way to choose it, and once chosen
      the way back to it, in their words. It is of that day only; 🔥 pressed anew asks anew. */
  const tryRow = (thought: { body: string; reaction?: LineReaction | null }, begin: (saying: string) => void): BubbleRow | undefined => {
    const felt = unheard ? null : feltOf(thought);
    if (felt?.kind !== 'try' || openingDay(Date.parse(felt.at)) !== openingDay()) return undefined;
    const chosen = triedOn(storageScope?.profileId, thought.body, felt);
    return chosen ? { chat: true, ...goOn(chosen.id), ...(chosen.said ? { theirs: true, label: formatMessage(locale, 'feelTryChose', { what: chosen.said }) } : {}) }
      : { chat: true, disabled: talking, label: say('feelTryRow'), run: () => begin(say('feelTryAsk')) }; };
  /** A chat on one memo of theirs, or on what was said of it, begun with what they press. Its words are read
      whole first: the server opens a chat on a memo by exactly those. */
  const beginOnSave = (id: string, line: string | null, saying?: string | null, asked = false) => { const begin = (own: string) => chatOn({ ...(line ? { ask: line } : {}), turn: true, another: true, quote: own, inspirationId: id, say: saying,
      selection: { locale, text: asked && line ? line : own, source: { kind: 'inspiration', id, ...(asked ? { asked: true } : line ? { reaction: true } : {}) } } });
    void fetchInspiration(id, { profile: storageScope?.profileId }).then(one => begin(one.text.trim()), () => begin(inspirations?.find(row => row.id === id)?.preview.trim() ?? '')); };
  /** The way to today's one thing, for what is said now and is no line of a reading. */
  const tryHere = (): BubbleRow | undefined => { const now = feelable; if (!now || now.of === 'night') return undefined;
    const pr = now.of === 'principle' ? principles.find(row => row.id === now.id) : undefined, told = now.of === 'asked' ? nearSaid?.saves[0]?.id ?? monthsAsked?.save.id : undefined;
    if (now.of === 'principle' ? !pr : now.of === 'asked' ? !told : now.of !== 'thought' && now.of !== 'save') return undefined;
    return tryRow(now, saying => pr ? chatOnPrinciple(pr, saying, true) : beginOnSave(told ?? now.id, now.of === 'save' ? null : now.body, saying, now.of === 'asked')); };
  /** The page of what stands near: the line and what it came from. The memo itself opens as the memo. */
  const nearPage = (near: ApiNear): BubbleRow | undefined => near.near === 'save' ? { at: 'from', label: say('worldLineThen'), run: () => openLinked(near.id) }
    : pageRow({ id: near.id, of: nearLabel(near), line: near.text, saves: inOrder(near.saves), share: offline ? undefined : sendHome });
  /** What was said of one save, said again: the talk it has on the day it is saved. */
  const nearMore = (near: ApiNear): BubbleRow | undefined => { if (near.near !== 'thought' || near.saves.length > 1 || !near.asks?.length || offline || stillDays) return undefined;
    const begun = chatOnSubject(storageScope?.profileId, near.id), asks = asksOrOffers(near.text);
    return { at: 'talk', disabled: talking, ...(begun ? goOn(begun) : { chat: true, label: say(asks ? 'worldLineAnswer' : 'worldLineMore'), run: () => beginOnSave(near.id, near.text, asks ? undefined : null) }) }; };
  const monthsPage = (told: ApiAsked): BubbleRow => ({ at: 'from', label: say('worldAskedOpens'), run: () => openLine(monthsLine(told)) });
  /** The memo of the day before, where it is. */
  const openLineBack = () => { const id = lineBack?.id, nav = viewNavigationRef.current;
    if (id) carryToSave(id, () => nav.write({ ...(nav.view ?? EMPTY_VIEW), open: 'saves', line: null, note: id, compose: false, conversationId: null })); };
  const nearLabel = (near: ApiNear): string => { const at = near.from ? Date.parse(near.from.length === 10 ? `${near.from}T12:00:00` : near.from) : 0;
    return near.near === 'thought' ? say(near.saves.length > 1 ? 'kindTwo' : 'kindFromSave') : near.near === 'save' ? say('kindBefore') : near.near === 'asked' ? formatMessage(locale, 'worldAskedIn', { month: monthName(at, locale) })
      : near.from === dayKey(Date.now() - 86_400_000) ? say('lastNightLine') : dateWords(at, Date.now(), locale); };
  /** The one row under a line: its page, or for a line that itself asks, the
      chat that answers it (its words open the page). Offline it is the page. */
  const entryRow = (entry: Entry): BubbleRow | undefined => { if (entry.from === 'nothing' || stillDays) return undefined;
    const page = entryLine(entry);
    /* They want to do something about it: the row is the way, and nothing is asked of a model until it is pressed. */
    const today = tryRow(entry, saying => chatOnEntry(entry, saying, true));
    if (today) return today;
    /* Something to do is answered by its faces, and only a question by a chat: never two ways side by side. */
    return lineKind(entry.body) === 'asks' && page.ask ? { at: 'talk', chat: true, disabled: talking, ...page.ask } : pageRow(page); };
  /* A principle's address holds nothing else (`view-location`), so its save
     opens as its own place, and its one way back is the principle, open as it was. */
  const openPrincipleSave = (id: string) => { const nav = viewNavigationRef.current;
    carryToSave(id, () => nav.write({ ...EMPTY_VIEW, wallId: nav.view?.wallId ?? null, open: 'saves', note: id })); };
  /* ═══ A PATTERN STILL FORMING, ASKED IN THE BUBBLE (design F3) ════════
     Only before there is a read — with one, the read is what the bubble is
     for — and never on an agent's wall, whose patterns are the agent's. */
  const tentativeClaim = !standingAsAgent && !lead && !stillDays && !putOffHere && !plainHeld && (oneAsk === null || oneAsk === 'review' || isOffer) ? claimQueue.find(claim => claim.status === 'emerging' && !askHadItsDays(claim.statement)) ?? null : null;
  /* Before paint, so no offer and no "nothing to say" is drawn and then taken away. */
  const placeNow: FirstPlace = askWaits ? 'loading' : lead ? lead.from !== 'nothing' ? 'says' : restsNow ? 'rests' : 'soon' : hunch || lineBack ? 'says'
    : tentativeClaim || importWaits || asksForFirst || oneAsk === 'asked' || oneAsk === 'visit' || savedInAll === 0 ? 'asks' : restsNow ? 'rests' : !hunchAsked ? 'loading' : beingRead ? 'soon' : 'quiet';
  /* While a save is on its way its place stays as it was: an ask that waits for it comes back to its own dot. */
  useLayoutEffect(() => setFirstPlace(was => saveUnderway && was !== 'loading' ? was : placeNow), [placeNow, saveUnderway]);
  /** What stands there now with something to press; `undefined`: something is over it, and it is what it was. */
  const standsFirst = bubbleFree && companionPrompt !== 'reading' ? null : !readingPlaceOpen || !atNowView || firstLineHeld || !bubbleHoldsTheLine || phase !== 'ready' ? undefined : lead || hunch || importRun || hereAlone || standingAsAgent ? null
    : principleAsks ? 'asked' as const : introSays ? 'door' as const : tentativeClaim && !lineBack ? 'claim' as const : lineBack ? 'line' as const : askToImport ? 'import' as const : restsQuiet ? 'said' as const : null;
  /* Held once it has been there to be read: what one drawing passes through on its way to another was in front of nobody. */
  useEffect(() => { if (standsFirst === undefined) return undefined;
    if (standsFirst === null) { setStoodFirst(null); return undefined; }
    const at = presses.current; setStoodFirst(was => was && (was.what !== standsFirst || was.at !== at) ? null : was);
    return whenInFront(HELD_MS, () => setStoodFirst({ at, what: standsFirst })); }, [standsFirst, promptChoice, presses]);
  const [answering, setAnswering] = useState(false);
  const [answerFailed, setAnswerFailed] = useState(false);
  /* Yes / Not really: the same verdict the review sends, then the claim
     leaves the queue — no page, no sheet. A failure keeps it and says so. */
  /* ANYTHING THAT TAKES THE BUBBLE AWAY cancels the line it was about to
     say: leaving the view, a review, the scope, a chat or a note opening,
     the panel, a hunch or an ask arriving, an overlay. */
  useEffect(() => { cancelDissolve(); }, [atNowView, reviewing, promptScope, mouthOpen, panelOpen, savedNoteOpen, seek,
    viewNavigation.view, hunch, harvestWhy, thingShare, cancelDissolve]);
  /** How often they had pressed on when they answered a card: what comes of it later is not said over what they read by then. */
  const answeredAt = useRef<SincePress | null>(null);
  const answerTentative = async (claim: ApiClaim, value: 'true' | 'not_true') => {
    if (answering) return;
    wakaFeels(value === 'true' ? 'me' : 'no');
    setAnswering(true); setAnswerFailed(false);
    const since = sinceNow();
    try {
      const sent = sayVerdict(claim.id, value, undefined, claim.contested, claim.statementRevision);
      const ok = sent ? await sent : false;
      /* The breath is for what comes NEXT, once the verdict is in and the
         next bubble mounts; a failure keeps the same bubble, still. */
      if (ok) {
        setClaimQueue(queue => queue.filter(row => row.id !== claim.id));
        /* Heard after they pressed on: what they read stays, and nothing is said over it. */
        if (!since.here()) return;
        breathe();
        /* And it is answered as what it was, as the sitting's last card is (2026-12-29): the next thing WAKA wanted came up in its place. */
        if (!claimQueueRef.current.some(row => row.id !== claim.id && row.status === 'emerging')) since.say(say(value === 'true' ? 'worldSittingYes' : 'worldSittingNo'));
      }
      else setAnswerFailed(true);
    } catch { setAnswerFailed(true); }
    finally { setAnswering(false); }
  };
  /* ═══ SAVES → PATTERNS → PRINCIPLES (design F4) ══════════════════════════
     Pulled up over the home; it goes down again whenever home is left.
     Principles are read for it once per profile, the same GET their own
     page makes. */
  /* ═══ THE CORNERS ARE HOME'S, AND ONLY HOME'S (nav system R6) ═══════════
     Me / My agent top-left, i and settings top-right, stand on Now and the
     agent wall at rest and nowhere else: every page and sheet owns its top
     row through its header. ONE boolean, read by both corner clusters, so
     the two can never disagree about where they stand again. */
  const homeChromeShown = atNowView && !reviewing && !panelOpen && !mouthOpen && !savedNoteOpen &&
    seek === null && !thingShare && !inSky;
  /* ═══ ONE SAVED PAGE (founder, 2026-11-10: "why are there 2 views of
     this") ═══ The handle, a read's See all and a save's See all pulled up
     a sheet titled Saved with its own search and a "Saved ›" heading that
     opened the archive, also titled Saved with its own search. Now every
     one of them opens the archive, the one page that has every save, the
     search and Deleted. The sheet's patterns went to Principles. */
  /* ═══ ONE CARD, HOWEVER IT IS OPENED (founder, 2026-11-30) ═══ It was a
     sheet pulled up from the handle; on a desk that "looks a little weird",
     so the handle and Trash all open the same days card
     over the dimmed home, growing out of whatever was pressed
     (`SavesOverlay`). */
  const savesOpen = viewNavigation.view?.open === 'saves';
  const openSheet = useCallback(() => { atTheirOwn(listViews.inspirations); raiseSheet(() => openOverHome('saves'), '.waka-days-card'); feel('light'); }, [openOverHome, listViews.inspirations]);

  /* ═══ THE NOTE BAR'S PARTS (design E3, Writing, PhotoNote) ═══════════════
     They stood in the dock's middle group; the notepad draws them now, in a
     slim row UNDER its words so the words get the whole width — mic on the
     left, Save on the right. TAP the mic to start and TAP "Done" to stop:
     never held (holding is unusable while walking or retelling a talk). The
     state line rides between them. */
  const noteBarMic = (<>
                {dictationAvailable() ? (
                  /* NO STOP HERE: while the microphone listens the bar gives
                     way to `ListeningView`, whose Done ends it. */
                  (
                    <button type="button" className="waka-dock-tool" data-listen-mic=""
                      aria-label={say('worldComposerDictate')} title={say('worldComposerDictate')}
                      disabled={!composerDraft.available}
                      /* THE PRESS CLEARS THE ANSWER TO THE LAST ACT, which
                         is what every other act on this page does —
                         typing, opening the notepad and saving all call
                         `setMouthNote('')`. It matters more here than
                         anywhere else: the line it clears would otherwise
                         outrank the cloud disclosure (see `composerState`),
                         so a stale complaint about a file was enough to
                         open the microphone with nothing said about where
                         the audio goes. Nothing true is lost — the marked
                         file is still marked on screen, and the next press
                         of Save says so again. */
                      onClick={() => { setMouthNote(''); dictation.start(); }}><HomeActionIcon kind="record"/></button>
                  )
                ) : supportedRecordingType() ? (
                  recording.phase === 'idle' ? (
                    <button type="button" className="waka-dock-tool"
                      aria-label={say(inputMedia.some(m => m.type === 'audio') ? 'worldComposerRecordAgain' : 'worldComposerRecord')}
                      disabled={!composerDraft.available || notepadRecordBlocked}
                      onClick={startNotepadRecording}><HomeActionIcon kind="record"/></button>
                  ) : (
                    /* STOP KEEPS IT, CANCEL THROWS IT AWAY — both, because a
                       recording you can start and stop but not discard is
                       worse than one you cannot start. Stop stands in the
                       microphone's own slot for the reason dictation's does
                       (above); the clock — words, because a red dot cannot
                       say how long you have been talking — rides in the
                       state line. CANCEL IS ITS OWN ITEM BESIDE STOP, as on
                       dev (review): inside the state line it was ellipsized
                       with it and its press clipped to ~17px on a phone. */
                    <>
                      <button type="button" className="waka-dock-tool waka-dock-tool--live"
                        disabled={recording.phase === 'finishing'}
                        onClick={() => void recording.stop()}>{say('worldComposerDictateStop')}</button>
                      <button type="button" className="waka-dock-item waka-dock-cancel"
                        disabled={recording.phase === 'finishing'}
                        onClick={() => void recording.cancel()}>{say('worldComposerCancelRecording')}</button>
                    </>
                  )
                ) : null}
  </>);
  /* SAVE IS AN ICON, AND IT NEVER FILLS (founder, 2026-11-12: "instead of
     send and stop, use icons ... that goes for save in inspiration as
     well"): the Save glyph, full ink when there is something to save, dim
     when there is not, named Save for a screen reader. It says why it
     cannot be pressed, as the chat's Send does. */
  /* ═══ SAVE, AND SAVE AS DRAFT BESIDE IT (founder, 2026-11-26: "add clear
     save as draft option on this page. perhaps dropdown arrow next to save
     button and have save as draft as text") ═══ The arrow opens one word
     above it; the draft keeps the words and goes home. */
  /* ═══ THE SAVE PEBBLE (2026-11-30, the J boards) ═══ "Save" in words, an
     outlined pebble with a lit edge, never filled and never the disk.
     "Save as draft" under a chevron went with it: "Later", in the corner on
     a phone and beside Save on the page, keeps the draft. */
  /* AND IT IS THE ONE BUTTON A SAVE HAS (2026-12-28): under way it gives its
     place to the three lights, and a save that failed is sent again from
     here ("Try again"), where a second word stood over a dead Save. */
  const noteBarSaveLabel = saveRetries(inspirationSave) ? 'worldRetry' : 'worldKeep';
  /* A second recording asks which of the two to keep, so it cannot be saved in the same press. */
  const endsRecording = recording.phase === 'recording' && !inputMedia.some(item => item.type === 'audio') && canKeep({ ...keepReadiness, hasWords: true, recording: false, files: inputMedia.length + 1 });
  const noteBarSave = preparingInspiration || inspirationSave.busy ? null : (
    <button type="button" className="waka-dock-tool waka-dock-tool--keep waka-dock-save waka-note-bar-action waka-compose-save"
      aria-label={say(noteBarSaveLabel)} title={whyNotKeeping && !endsRecording && noteBarSaveLabel === 'worldKeep' ? say(whyNotKeeping) : undefined}
      disabled={noteBarSaveLabel === 'worldKeep' && !composerCanKeep && !endsRecording}
      onClick={(event) => {
        if (endsRecording) { saveRecorded(); return; }
        if (noteBarSaveLabel === 'worldKeep') { void keepIt(); return; }
        /* the button gives way to the lights: the page takes the caret's place */
        event.currentTarget.closest<HTMLElement>('[data-jar-surface]')?.focus({ preventScroll: true });
        void inspirationSave.retry();
      }}>{say(noteBarSaveLabel)}</button>
  );
  /* ═══ SEVERAL NOTES PASTED INTO ONE (2026-12-29) ═══ A quiet way beside
     Save, and only after a paste: never while somebody is writing a list. It is
     also the way on for a paste longer than one inspiration holds. */
  const apart = !noteBarSave || inputMedia.length || recording.phase !== 'idle' || atWall.kind !== 'self' || (whyNotKeeping && whyNotKeeping !== 'worldComposerTooLong') || !(pastedBig || whyNotKeeping) || !(pastedNotes?.notes.length) ? null
    : <span className="waka-dock-state" data-said=""><button type="button" data-note-apart onClick={() => { void keepDraft(); const now = composerDraft.current.current; setToBring({ ...pastedNotes, note: { id: now.id, revision: now.revision, text: draftRef.current } }); }}>{say('bringApart')}</button></span>;
  const noteBarState = apart && (!composerState || whyNotKeeping === 'worldComposerTooLong') ? apart : (<>
                {/* (Dictation has no line here: while it listens the bar is
                    `ListeningView`, which says where the audio goes.) */}
                {recording.phase !== 'idle' ? (
                  /* THE CLOCK IS NOT A LIVE REGION (review): inside
                     `role="status"` a screen reader re-announced it every
                     second. The disclosure and a one-word "Recording" are
                     the live part; the clock is for eyes and is hidden. */
                  <span className="waka-dock-state">
                    {/* Shown for eyes; said by `LiveWord`, which mounts empty
                        and fills a beat later so the words are announced. */}
                    {composerState ? <span aria-hidden="true">{composerState}</span> : null}
                    {/* ONE "Recording" AT A TIME (review): the composer foot says it
                        while the mouth is closed (`!mouthOpen`), so the bar says it
                        only while the mouth is open — never both regions at once. */}
                    <LiveWord text={composerState || (mouthOpen ? say('worldComposerRecordingNow') : '')} />
                    <span aria-hidden="true">{clockWords(recording.seconds)}</span>
                  </span>
                ) : inspirationSave.phase !== 'idle' && inspirationSave.phase !== 'saving' ? <AuthoredSaveNotice save={inspirationSave} locale={locale} inBar />
                  /* getting it ready and sending it are one wait, in one place, so it is said once (2026-12-29) */
                  : inspirationSave.phase === 'saving' ? <span className="waka-dock-state" role="status"><WorkingLights words={say('worldSaving')} /></span> : composerState ? (
                  composerWaits ? <span className="waka-dock-state" role="status"><WorkingLights words={composerState} /></span>
                    : <span className="waka-dock-state" role="status" data-said="">{composerState}</span>
                ) : null}
  </>);
  const backgroundHidden = Boolean(viewNavigation.view?.open || viewNavigation.view?.conversationId || viewNavigation.view?.principleId || viewNavigation.view?.compose || walkingHome);
  const feltLeft = feltGone && feltGone.profile === storageScope?.profileId && feltGone.body !== feelable?.body ? feltGone : null;
  const feltHeld = feelable && !(importRun && !lead && !hunch) && !backgroundHidden && homeChromeShown && !firstLineHeld && !(unheard && !feltNow) ? feelable : null;
  /* ═══ WAKA ANSWERS A YES AND A NO WITH ITS BODY (2026-12-30) ═══ (`lib/waka-feels`).
     A no shakes its head, eyes shut, as the face they pressed does. The moves are a file of their own: when its first
     load failed it is asked for again at the press, and that press is answered if they come while it is still fresh. */
  useEffect(() => onWakaFeels(feeling => {
    const press = pressedFace.current = { at: performance.now() }; simApiRef.current?.feel(feeling);
    if (!knows(feeling)) void bringHands().then(() => { if (pressedFace.current === press && performance.now() - press.at < 1_000) simApiRef.current?.feel(feeling); }, () => undefined);
  }), []);
  useFocusComesBack(backgroundHidden);
  useSpaceForWords(measured.mouth, phase === 'ready' && !backgroundHidden, makeWay);
  const behind = backgroundHidden || settingsUp || picturing ? { inert: '', 'aria-hidden': true } : {};
  /* ═══ DROP A SCREENSHOT ANYWHERE ON HOME, OR PASTE ONE (founder,
     2026-12-27: "I also want to build ability to just drag and drop
     screenshots right into the Waka surface") ═══════════════════════════
     On a desk, with home at rest, the whole window takes it:
       - files dropped or pasted go where the bar's picture button goes
         (a fresh page in the notepad, the pictures on it, the caret ready
         for a line, the same checks and the same refusals on the same
         tiles); a file that is not a picture goes where the note's file
         button goes (`addArrivedFiles`);
       - words or a link dragged in, or pasted (2026-12-29: a pasted picture
         was taken and pasted words did nothing), open the notepad with them, after
         whatever the draft already holds (as a share does).
     WHILE IT IS HELD OVER THE WINDOW ONLY LIGHT ANSWERS: the creature
     brightens and the pill, where the page will open, lights its edge. No
     box, no banner, no word. A drag that leaves the window, or ends
     anywhere else, puts everything back exactly.
     HOME AT REST, AND THE LIST OF WHAT WAS SAVED (2026-12-29: 내 영감 refused
     the very thing it is made of): the list gives way to the notepad, as its
     own "save" does. AND PRINCIPLES (2026-12-29), for a file: that page has its
     own way to a new inspiration, and a picture can be nothing else there. Words
     let go on it might be meant for a principle, so they are left alone. With the notepad open its own page takes the drop
     (`InspirationComposer`), an opened inspiration's page takes it for that
     one, and a chat puts it on the message being written
     (`ConversationPanel`). Anywhere else a file is refused by the pointer
     itself: left alone, the browser opened the picture in WAKA's place
     (2026-12-29). A drag begun inside this window (a link, selected words)
     is not an arrival and is left alone. A phone has no drag and is not
     listened to. While a save is being prepared the drop is refused in the
     creature's words, never taken and lost. */
  const atTheList = viewNavigation.view?.open === 'saves' && !viewNavigation.view.note && !savedNoteOpen && conversationProfile?.type === 'human';
  const atPrinciples = viewNavigation.view?.open === 'principles' && !lineAsked && !openPrinciple && atWall.kind !== 'agent';
  const takesDrop = phase === 'ready' && (homeChromeShown || atTheList || atPrinciples) && canWriteHere && composerDraft.available && !touchOnly && !offeredShare && !picturing;
  const [dropOver, setDropOver] = useState(false);
  const arrivals = useRef({ takes: false, takesWords: false, touch: false, busy: false, files: (_files: File[], _letGo?: { x: number; y: number }) => {}, words: (_words: string) => {}, refuse: () => {} });
  arrivals.current = {
    takes: takesDrop, takesWords: takesDrop && !atPrinciples, touch: touchOnly, busy: preparingInspiration,
    files: (files, letGo) => {
      setCharSay('');
      /* MORE THAN ONE NOTE HOLDS IS A HEAP (2026-12-30): each its own save, as
         the bar's picture button has them. It opened one note that held them
         all and could not be saved. */
      if (files.length > KEEP_FILE_LIMIT && storageScope) {
        if (importAbort.current) { arrivals.current.refuse(); return; }
        if (atTheList || atPrinciples) leaveOpen();
        pickImports(files, files.every(file => file.type.startsWith('image/')) ? 'photos' : 'files', letGo);
        return;
      }
      freshNoteFromHome(); startNewInspiration(); addArrivedFiles(files);
    },
    words: words => {
      const before = draftRef.current.trim();
      const next = before ? `${before}\n\n${words}` : words;
      draftRef.current = next; setDraft(next); setCharSay('');
      startNewInspiration();
    },
    /* said by the creature, so where the creature is */
    refuse: () => { if (atTheList || atPrinciples) leaveOpen(); setCharSay(say('worldDropWhileSaving')); },
  };
  useEffect(() => { if (!homeChromeShown || backgroundHidden || settingsUp) heapAway(); }, [homeChromeShown, backgroundHidden, settingsUp]);
  useEffect(() => { if (!takesDrop) { attention.current.held = null; setDropOver(false); } }, [takesDrop]);
  /* AT A DESK A LETTER BEGINS A NOTE (2026-12-30, `lib/just-start`): a page of
     its own, as the picture button and the microphone open; a draft begun
     before is set aside and comes back when this one is done. */
  useJustStart({
    here: takesDrop && homeChromeShown && !backgroundHidden && !settingsUp && composerDraft.ready, busy: preparingInspiration,
    begin: () => { setCharSay(''); freshNoteFromHome(); startNewInspiration(); return draftRef.current; },
    onWords: words => { draftRef.current = words; setDraft(words); },
    onFind: () => openSeekRef.current(), label: say('worldBarKeepThought'),
  });
  /* Going through the rest of theirs, while the server says it is. (Eyes down
     for "I'll read it first" was tried: 3px, and nobody would see it.) */
  const seeking = keptMoment?.kind === 'looking' && keptMoment.at === 'comparing';
  attention.current.to = !homeChromeShown ? null : seeking ? 'inspirations' : null;
  useEffect(attend, [homeChromeShown, seeking]);
  useEffect(() => {
    let own = false;
    const carries = (event: DragEvent) => {
      const types = [...(event.dataTransfer?.types ?? [])];
      return types.includes('Files') || types.includes('text/plain') || types.includes('text/uri-list');
    };
    /* Words let go in a field (the list's search) are that field's. */
    const intoField = (event: DragEvent) => isEditableTarget(event.target) && ![...(event.dataTransfer?.types ?? [])].includes('Files');
    const takes = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ? arrivals.current.takes : arrivals.current.takesWords;
    /* A file nothing here takes: "not here", never the browser's own page. */
    const refuse = (event: DragEvent) => {
      if (arrivals.current.touch || !event.dataTransfer || ![...event.dataTransfer.types].includes('Files')) return;
      event.preventDefault(); event.dataTransfer.dropEffect = 'none';
    };
    const started = () => { own = true; };
    const ended = () => { own = false; setDropOver(false); };
    const over = (event: DragEvent) => {
      if (own || event.defaultPrevented || !carries(event) || intoField(event)) return;
      if (!takes(event)) { refuse(event); return; }
      event.preventDefault();
      setDropOver(true); attention.current.held = { x: event.clientX, y: event.clientY }; attend();
    };
    /* Out of the window: no element is entered next. Crossing between
       elements inside it is not leaving. */
    const left = (event: DragEvent) => { if (!event.relatedTarget) { attention.current.held = null; setDropOver(false); attend(); } };
    const dropped = (event: DragEvent) => {
      attention.current.held = null; setDropOver(false); attend();
      if (own || event.defaultPrevented || !carries(event) || intoField(event)) return;
      if (!takes(event)) { refuse(event); return; }
      event.preventDefault();
      if (arrivals.current.busy) { arrivals.current.refuse(); return; }
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length) { arrivals.current.files(files, { x: event.clientX, y: event.clientY }); return; }
      const words = plainListText(event.dataTransfer?.getData('text/plain') || event.dataTransfer?.getData('text/uri-list') || '').trim();
      if (words) arrivals.current.words(words);
    };
    const pasted = (event: ClipboardEvent) => {
      if (event.defaultPrevented || !arrivals.current.takes || isEditableTarget(event.target)) return;
      const files = pastedFiles(event.clipboardData);
      const words = files.length ? '' : plainListText(event.clipboardData?.getData('text/plain') ?? '').trim();
      if (!files.length && !(words && arrivals.current.takesWords)) return;
      event.preventDefault();
      if (arrivals.current.busy) { arrivals.current.refuse(); return; }
      if (files.length) arrivals.current.files(files); else arrivals.current.words(words);
    };
    window.addEventListener('dragstart', started); window.addEventListener('dragend', ended);
    window.addEventListener('dragover', over); window.addEventListener('dragleave', left);
    window.addEventListener('drop', dropped); window.addEventListener('paste', pasted);
    return () => {
      window.removeEventListener('dragstart', started); window.removeEventListener('dragend', ended);
      window.removeEventListener('dragover', over); window.removeEventListener('dragleave', left);
      window.removeEventListener('drop', dropped); window.removeEventListener('paste', pasted);
    };
  }, []);
  return (
    <div
      ref={measured.root}
      data-dropping={dropOver && takesDrop ? '' : undefined}
      /* ═══ THE WORLD STANDS DOWN WHILE AN ARCHIVE IS OPEN ═══════════════
         The scrim over these surfaces is deliberately translucent so the
         grain and the creature stay faintly behind them — that is what makes
         an archive read as THIS PLACE holding up what you kept, rather than
         as a page that replaced it. But translucency does not discriminate:
         the save box, the creature's voice and the processing line came
         through it too, and a composer drawn across a sentence somebody
         wrote is not depth, it is a collision.
         So the world's CHROME steps back and the world itself does not. */
      /* THE SAME THREE, so the DOM chrome and the canvas step aside
         together. They were two different conditions and the chat sat in
         the gap between them. */
      className={`jar${backgroundHidden ? " jar--aside" : ""}${harvestWhy && !mouthOpen ? " jar--agent-asking" : ""}${dissolving ? " jar--dissolving" : breathing ? ` jar--breath-${breathing}` : ""}`}
      aria-label="WAKA"
      data-picture={picturing ? '' : undefined}
      data-covered={phase !== 'ready' ? '' : undefined}
    >
      {/* the world's early face, until the first real frame: the same ground,
          the companion already home, one honest word. Shared with the auth
          splash so the whole way in is one unbroken place (founder,
          2026-08-27). z above every layer — chrome must not poke through a
          frame that claims nothing is ready yet. */}
      {canvasCovered ? null : <UntilDrawn />}
      {phase !== "ready" ? (
        <div style={{ position: "absolute", inset: 0, zIndex: 60 }}>
          {/* A FAILED LOAD SAID "LOADING" FOREVER. This screen sat at z 60
              over the failure line and its reason (z 7, at the bottom of
              this tree), and the retry the field loader keeps in
              `retryFieldRef` was never called by anything. So the screen
              itself turns into the failure: what went wrong, why, and the
              two ways out a person can actually take from here. */}
          <LoadingHome problem={phase === "failed" ? {
            message: say("homeLoadFailed"),
            detail: auth?.signOutFailed ? say('profileSignOutError') : failReason,
            actions: [
              { label: say("homeTryAgain"), onClick: () => {
                setFailReason(null);
                setPhase("loading");
                retryFieldRef.current?.();
                /* The same failure usually took the sky and the agent
                   roster with it, and the reading; one Try again asks for
                   all four. */
                void readSkyRef.current().catch(() => undefined);
                retryReadingLoadRef.current();
              } },
              ...(auth?.isAuthenticated ? [{ label: say("signOut"), onClick: () => {
                /* one that fails is said by `auth.signOutFailed` */
                leaving.leave(() => { void auth.logout().then(() => navigate("/login", { replace: true })).catch(() => undefined); });
              } }] : []),
            ],
          } : null} />
        </div>
      ) : null}
      {leaving.asking}
      {navigationProblem ? <div className="jar-navigation-notice" role="alert" data-jar-chrome="1">
        {/* A NOTICE IN THE MIDDLE OF THE SCREEN HAS TWO WAYS OUT: Home in its
            own row under the message, and Escape (the listener below). The
            view that failed is not there to go back to, so leaving IS going
            home. (A corner close laid over the message went, 2026-11-09:
            the row already said the same thing.) */}
        <p>{say(navigationProblem === 'unavailable' ? 'worldPrivateLinkUnavailable' : 'worldLinkUnavailable')}</p>
        {auth?.signOutFailed ? <p>{say('profileSignOutError')}</p> : null}
        <div className="jar-navigation-notice-acts">
        {navigationProblem === 'retryable' ? <button type="button" onClick={() => viewNavigation.write(viewNavigation.view ?? { ...EMPTY_VIEW }, { replace: true, query: viewNavigation.query })}>{say('worldRoomHistoryRetry')}</button> : auth?.isAuthenticated ?
          <button type="button" onClick={() => {
            const from = viewNavigation.href;
            leaving.leave(() => { void auth.logout().then(() => navigate('/login', { replace: true, state: { from } })).catch(() => undefined); });
          }}>{say('worldSwitchAccount')}</button> : null}
        <button type="button" onClick={() => viewNavigation.write({ ...EMPTY_VIEW }, { replace: true })}>{say('worldBackHome')}</button>
        </div>
      </div> : null}
      {/* ═══ A CLIP THAT DID NOT ATTACH IS SAID HERE, NOT IN THE ARCHIVE (L12)
          The archive's recorder lives on this page, so its upload can fail
          after the archive has closed — and the archive's own failure line
          went with it. This line is this page's: it names the note the clip
          was made on, stays until Try again lands it or × lets it go, and
          says one failure at a time (the next waits behind it). */}
      {archiveClips.failures[0] ? (() => {
        const failure = archiveClips.failures[0];
        const words = failure.target.label.trim().replace(/\s+/g, ' ');
        const note = words.length > 32 ? `${words.slice(0, 31).trimEnd()}…` : words;
        return (
          <div className="waka-clip-failed" role="alert" data-jar-chrome="1" data-jar-interactive="1">
            <span className="waka-clip-failed-words">{failure.storageFailed ? say("worldRecordingDraftUnavailable") : failure.reason
              /* the recorder's own failure: there is no clip to try again */
              ? note ? formatMessage(locale, 'worldRecordingProblemFor', { note, problem: say(failure.reason) }) : say(failure.reason)
              : note ? formatMessage(locale, 'worldRecordingAttachFailed', { note })
              : say('worldRecordingAttachFailedUntitled')}</span>
            {failure.file ? <button type="button" className="waka-clip-failed-retry" onClick={() => archiveClips.retry(failure.id)}>{say('surfaceUnavailableRetry')}</button> : null}
            <button type="button" className="waka-clip-failed-close" onClick={() => archiveClips.dismiss(failure.id)}>{say('worldSourceDismiss')}</button>
          </div>
        );
      })() : null}
      {/* the volume: a layout-tall gradient the camera descends through */}
      <div ref={measured.atmos} className="jar-atmos" aria-hidden="true" />

      {phase === "ready" ? (
        <div ref={measured.hq} className="jar-hq" {...behind}>
          {/* ---- ONE COLUMN PER WALL (v10) ----
              Agents to the left, you at the origin, rooms to the right. A
              column is dark until the traveler has arrived with complete data
              — then it is whole: name, ambition arriving word by word, what it
              turned away from, the forming line. Once woken it stays.

              What is NOT here, on any wall, is a field: there is one field and
              it is yours, it lives below all of these, and it does not slide
              sideways when you travel. */}
          {walls.map((w) => {
            const key = spaceKey(w);
            const here = w.kind === atWall.kind && w.id === atWall.id;
            /* the wall you are standing on is the one the dial winds; every
               other wall shows what it holds NOW */
            const c = here ? chrome : wallChromeNow.get(key) ?? null;
            /*
             * AN AGENT WAITS FOR ITS BUNDLE — #281's ruling, kept whole.
             * Memory is fetched per wall, so an agent's wall genuinely has
             * nothing to draw until its bundle lands. Your own is always
             * ready: its material is the archive this page is built from.
             *
             * A ROOM USED TO BE THE THIRD ANSWER, and it was the hard one.
             * Its half read `c !== null && !failedGroups.has(w.id)` — the
             * room is ready when its WORDS ARE KNOWN — and that wording was
             * fought for twice. The founder: "if new content, then have it
             * ready before i get there" (2026-08-27), then "dont make the
             * text be there and reload when character goes to the room"
             * (2026-08-30), prefaced with "i think i already asked u to fix
             * this", and they had. An earlier draft of that merge said
             * `w.kind !== "group"` and would have called every agent ready
             * before it had anything. The ruling survives for the two kinds
             * that remain; the room it was written about does not (founder,
             * 2026-10-12: "방 없애").
             *
             * THE GROUND IS NOT THIS. It still pours on arrival, and should:
             * a ground filling as you get there is the world answering a move
             * you made. A sentence appearing because you looked is not.
             */
            const ready =
              w.kind === "self" || (agents ?? []).some((a) => a.agent.id === w.id);
            return (
              <div
                key={key}
                className="jar-wallcol"
                {...(!here ? { inert: '', 'aria-hidden': true } : {})}
                /* `data-kind` was once a question — a room of nothing but
                   machines was set in the machine hand, so the typography and
                   the body could never disagree about what kind of mind you
                   were standing in. With rooms gone the kind IS the answer. */
                data-kind={w.kind}
                style={{ left: `calc(var(--jar-vw, 100vw) * ${w.col})` }}
              >
                {/* THE SKY'S SENTENCE LIVES IN THE SKY (founder, 2026-08-27,
                    video: "feels like your philosophies that text appears
                    rather than it was in the sky already and we went to the
                    sky"). It was chrome — screen-positioned, mounted on
                    arrival — so the words appeared BECAUSE you looked, which
                    is the one thing this world never does: the world never
                    moves unless the user moved it, and it never materialises
                    either. It stands in the wall's own column now, at the
                    sky's own height (`--jar-sky-top`, written by the layout
                    pass beside the volume's), and travelling up simply
                    brings it into frame. One per wall — every wall has its
                    own sky. */}
                {ready ? (
                  <div
                    className={
                      w.kind === "self"
                        ? "jar-values-room jar-values-room--live"
                        : "jar-values-room"
                    }
                    data-jar-chrome="1"
                    /* OUT OF FRAME IS OUT OF REACH (audit f2afcbe2). The sky
                       stands at its own height above Now, so from Now its
                       principle rows sat at y=-654…-307 — and were the FIRST
                       three Tab stops on the home screen, lighting nothing a
                       person could see. Inert only while it is wholly out of
                       frame: `skyInView` flips the moment the camera rises
                       above Now (review: `inSky` waits for half-way, which
                       left a sky already on screen unreachable). */
                    {...(!(here && (inSky || skyInView)) ? { inert: '', 'aria-hidden': true } : {})}
                  >
                    {/* THE SKY KEEPS ITS PROMISE. The forming copy says "keep
                        capturing, and this sky will start to fill" — so once
                        something HAS been adopted, showing the promise again
                        would be the sky lying about itself (founder,
                        2026-08-31: "shouldn't this show up in the
                        philosophies & values page?"). Held values speak in
                        the sky's own voice, rank as order, no numerals, no
                        heading — and the sky is the layer's ONE home now:
                        the verbs live here too (founder, 2026-09-01: retire
                        "how you choose"; the wall line predated a sky that
                        could hold anything). The active profile owns these
                        rows, including when its human owner opens an agent. */}
                    {here ? <PrincipleRead
                      key={`${memoryProfileId}:${spaceKey(w)}`}
                      profileId={w.kind === "agent" ? w.id : undefined}
                      name={w.name}
                      active={here && !offlineRef.current}
                      locale={locale}
                      onRead={acceptPrinciples}
                      justAsked={() => { const asked = principlesAsking.current;
                        return asked && asked.profileId === memoryProfileId && Date.now() - asked.at < 5_000 ? asked.rows : null; }}
                    /> : null}
                    {/* AN EMPTIED SKY SAYS HOW IT FILLS (design audit,
                        2026-12-07; the 08-31 audit's open question). The sky
                        is reached by opening a principle, but the last one
                        removed while standing here, or an old link, left a
                        dark screen with only the way back. It says what the
                        Principles page says while it waits, in the same words. */}
                    {here && principlesRead && principles.length === 0 ? <>
                      <p className="jar-values-eyebrow jar-label">{say("worldPrinciplesShortcut")}</p>
                      <p className="jar-values-lead jar-values-empty">{say("worldGroundNone")}</p>
                    </> : null}
                    {!here && w.kind === "agent" ? (
                      <>
                        <p className="jar-values-lead">
                          {formatMessage(locale, "worldValuesLeadOther", { name: w.name })}
                        </p>
                        {/* STRIPPED: the sub-line explaining what principles
                            are and that they take time. Founder, 2026-11-12:
                            "strip all unnecessary descriptive text across the experience". */}
                      </>
                    ) : null}
                    {/* NOTHING IS DECLARED HERE. What stood in this slot was
                        `declare one`, and under it a two-line draft with
                        `declare it · not now` — the one act on this band that
                        was not about a sentence already on screen. Founder,
                        2026-09-08: "You cannot declare your own values. This
                        can only be generated. So remove this option." It
                        reverses their own ruling of 2026-09-01, which put the
                        verb here so a person with no values could give their
                        word first, and the reversal is the stronger reading of
                        the layer: a value is what the evidence turned out to
                        say about you, so a value you can type is a claim
                        nothing under it has to earn. The empty state above
                        now says the whole truth about this band — it fills
                        when there is enough kept to fill it, and not before. */}
                  </div>
                ) : null}
                {ready && c ? (
                  <div
                    /* ═══ ONE STATEMENT ON THE SCREEN, AND THE CREATURE HAS
                           FIRST CLAIM ON IT ════════════════════════════════
                       Founder: "I feel like this page is trying to do too much
                       at once. It's trying to show the user the top of mind,
                       ask them to save the inspiration, and also asking them
                       to review the claim."

                       Six products were torn down end to end — Oura, Readwise,
                       Day One, Spotify Wrapped, Finch, Whoop — and every one
                       of them puts EXACTLY ONE derived object on its home
                       screen. Not one stacks even two. This screen stacked
                       four.

                       So the statement band yields while the creature is
                       asking. Your top of mind and WAKA's question are both
                       sentences about you, in the same register, and showing
                       them together is what made the screen read as two
                       products arguing. The band comes back the moment the
                       sitting is answered — which is the whole point, because
                       what comes back has been rewritten by the answers.

                       THIS IS ONLY POSSIBLE NOW. Yielding used to be
                       unthinkable: `companion.y` was measured from this
                       block's live height, so hiding it would have thrown the
                       creature up the screen. The position is a function of
                       the window alone now, so the band can collapse to
                       nothing and the creature does not move a pixel. */
                    className={`jar-hq-inner${here&&w.kind==='self'&&storageScope&&!offline&&atNow?' jar-hq-inner--activities':''}${here&&(w.kind==='self'||(w.kind==='agent'&&atNow))&&!mouthOpen?' jar-hq-inner--yielded':''}`}
                    /* AN AGENT'S WALL YIELDS TOO, now that its bubble holds its
                       own reading: the poster printed the same sentence huge
                       behind the bubble (screenshot check, 2026-10-16).
                       BUT ONLY AT THE PRESENT. The bubble says what is on the
                       agent's mind NOW; wound back, the poster is the only
                       place the agent's history (and its `asOf`) is said, so
                       it stays and the agent's bubble steps out instead (code
                       review round 2, 2026-10-16). */
                    ref={w.kind === "self" ? measured.hqInner : undefined}
                    /* A COLLAPSED BAND IS UNSEEN, SO IT IS UNREACHABLE TOO.
                       Height zero hid its contents from the eye but not from
                       Tab or a screen reader: the audit at f2afcbe2 tabbed
                       onto a "Details" button inside it with nothing on
                       screen to show where focus had gone. `inert` takes the
                       whole band out of focus order and the accessibility
                       tree while it yields (React 18 has no typed prop for
                       it, hence the spread of a plain attribute). */
                    {...(here&&(w.kind==='self'||(w.kind==='agent'&&atNow))&&!mouthOpen ? { inert: '', 'aria-hidden': true } : {})}
                  >
                    {/* R01 makes the personal reading explicit while keeping
                        the existing field, headline and companion layout. */}
                    {here&&w.kind==='self'&&(inspirations?.length||fieldBeyond||readingLoadPhase!=='ready')?<div className="jar-reading-heading" data-jar-chrome="1">
                      {/* THE NAME AND ITS EXPLANATION MOVED TO THE SWITCHER.
                          Both stood here: "Top of mind", and a hover card
                          saying how it is made. The switcher at the top of
                          the screen now names the view, so printing the same
                          two words again sixty pixels below it was the exact
                          duplication that change removed everywhere else.
                          The explanation went with the name — it belongs on
                          the thing that names the view, not on a second label
                          beside it.
                          What is left here is the one thing that is about
                          THIS reading rather than about the view: whether you
                          are looking at a current one. */}
                      {atNow ? null : <span>{say('worldReadingEarlier')}</span>}
                      {/* "Changes" left the home screen with the other two
                          explainers. What moved in the reading since last time
                          is worth having, but it is a thing to go and look at,
                          not a control sitting beside the sentence — the top of
                          the page is for the sentence. */}
                      {atNow&&topOfMind?.id&&storageScope&&!offline&&(inField||inSky)?<ReadingChanges key={`${storageScope.profileId}:${topOfMind.id}`} profileId={storageScope.profileId} readingId={topOfMind.id} locale={locale} compact/>:null}
                    </div>:null}
                    {/* THE BAND THIS SITS IN IS ALREADY HEIGHT-ZERO ON THE
                        WALL YOU ARE STANDING ON — see `jar-hq-inner--yielded`
                        on the line that builds this block's class. So the
                        companion's bubble carrying the reading (founder: "the
                        speech bubble should show its top of mind at the
                        moment") does NOT duplicate this heading: there is
                        nothing on screen to duplicate. A suppression was
                        written here for a duplication that does not exist,
                        and seventeen tests said so — the drift readout, the
                        board acts and the grounds all live under this
                        heading, reached by the dial rather than by the home
                        screen, and all of them went dark at once.

                        Noted rather than left silent, because the next person
                        to see the reading in two places will reach for the
                        same fix. The thing to change is which SURFACE the
                        expansion belongs to, not whether this renders. */
                    }
                    {c.text ? (
                      /* A STABLE KEY, AND A CARRIED/NEW SPLIT INSIDE IT.
                         The whole h1 used to be keyed by its words, so every
                         rewrite replayed every word — and the one thing a
                         person most wants to know about a self-description
                         ("has this been the same thing?") was invisible.
                         Words that survived a rewrite now stay lit and still;
                         only new words arrive. Scrub a wall's whole history
                         and you watch which words persist and which churn:
                         the spine is the still text, the drift is the
                         flicker. */
                      <h1
                        key={`poster-${key}`}
                        className="jar-poster"
                        /* ASK THE LOUDEST CLAIM WHERE IT CAME FROM.
                           The sentence itself is the control — there is no
                           button beside it, because a button beside a poster
                           is furniture and this layout has none. Only on the
                           wall you are standing on: the other columns are
                           read at a distance, not interrogated. */
                        data-jar-chrome={here ? "1" : undefined}
                        role={here ? "button" : undefined}
                        tabIndex={here ? 0 : undefined}
                        aria-expanded={here ? posterAsk : undefined}
                        onClick={here ? () => setPosterAsk((v) => !v) : undefined}
                        onKeyDown={
                          here
                            ? (ev) => {
                                if (ev.key === "Enter" || ev.key === " ") {
                                  ev.preventDefault();
                                  setPosterAsk((v) => !v);
                                }
                              }
                            : undefined
                        }
                      >
                        {posterWords(c.text, c.prevText)}
                        {c.awayFrom ? (
                          <> {c.awayFrom}</>
                        ) : null}
                      </h1>
                    )
                    /* THE EMPTY LINE IS SAID ONCE, BY THE CREATURE.
                       Founder, on this paragraph printed across the middle of
                       the screen with the speech bubble floating through the
                       word "formed": "I haven't formed anything yet should be
                       shown instead of the top of mind if it's not existing
                       yet."
                       The bubble carries it now (see `jar-char-bubble`), so on
                       the wall you are standing on this paragraph would be the
                       same sentence twice, in two registers, overlapping. It
                       still renders while the reading is LOADING or has FAILED
                       — those are facts about the fetch, not about the
                       companion, and the bubble says neither — and on every
                       wall the bubble is not over. */
                    /* ═══ AN AGENT'S WALL NEVER PRINTS THIS LINE ═════════
                       Founder, for at least the third time: "I told you so
                       many times that the agent should never say 'feeling
                       inspired save it', nor why is 'I haven't formed
                       anything yet' shown as a big text behind it."

                       It kept coming back because it was SUPPRESSED rather
                       than absent: the condition was "hide this while the
                       bubble is holding it", and `bubbleHoldsTheLine` is
                       false whenever the bubble is holding anything ELSE —
                       the creature speaking (`charSay`), the offer, a form
                       change. So every one of those states lifted the
                       suppression and the sentence came back up behind the
                       bubble, which is the screenshot, twice.

                       A condition with five ways to be false is not a rule.
                       An agent's wall has one place for its own words and it
                       is the bubble, unconditionally, so the paragraph is
                       not rendered there at all — there is no state left for
                       it to reappear in. */
                    : w.kind === 'agent' ? null
                    : here && bubbleHoldsTheLine && !topOfMind?.supportChanged ? null : (
                      /* NO GENERATED PLACEHOLDER, EVER. An invented ambition
                         for a wall that has not worked yet would teach the
                         reader that the poster is generated copy and destroy
                         the credibility of every wall they read afterwards. */
                      <p className={`jar-forming${w.kind === "self" && topOfMind?.supportChanged ? " jar-forming--attention" : ""}${w.kind==='self'&&!offline?' jar-forming--personal':''}${here&&w.kind==='self'&&atNow&&!offline&&readingLoadPhase==='failed'?' jar-reading-status':''}`}
                        role={here&&w.kind==='self'&&atNow&&!offline&&readingLoadPhase!=='ready'?(readingLoadPhase==='failed'?'alert':'status'):undefined}>
                        {here&&w.kind==='self'&&atNow&&!offline&&!topOfMind?.supportChanged
                          ?readingLoadPhase==='loading'?say('worldPersonalReadingLoading')
                            :readingLoadPhase==='failed'?<>{say('worldPersonalReadingLoadFailed')} <button type="button" className="jar-board-act" onClick={()=>retryReadingLoadRef.current()}>{say('worldRoomHistoryRetry')}</button></>
                            /* "NOT READY" AND "NOTHING KEPT" ARE DIFFERENT
                               FACTS, and this line told the second one to
                               people for whom the first was true. It asked
                               `inspirations?.length` alone — but the archive
                               arrives in pages, and on the first short page
                               that array is `[]` while `fieldBeyond` holds
                               the hundreds still coming. So an account with
                               two and a half thousand kept things was told
                               "keep something you want to come back to" for
                               as long as the walk took.

                               `fieldBeyond` is the remainder and the hint
                               below already consults it for exactly this
                               reason; this branch was the one place that
                               forgot to, which is why the bug only showed on
                               a cold load of a large archive — the hardest
                               state to catch by looking, and the one where
                               being told you have nothing is worst. */
                            :say(personalResting)
                          :c.formingAlt ?? say("worldFormingNothingAdopted")}
                      </p>
                    )}
                    {/* STRIPPED: the first-capture example line ("A thought,
                        a link…") under the empty reading. Founder, 2026-11-12:
                        "strip all unnecessary descriptive text across the experience". */}
                    {/* The dial's historical date stays attached to its read. */}
                    {c.asOf ? (
                      <div className="jar-asof jar-label">
                        {formatMessage(locale, "worldAsOf", { month: c.asOf })}
                      </div>
                    ) : null}
                    {here&&w.kind==='self'&&storageScope&&!offline?<div className="jar-reading-actions" data-jar-chrome="1">
                      {/* "Why this reading" left with "How this forms": the home
                          screen stopped carrying explanations of itself. Back
                          to today stays — it is not an explanation, it is the
                          way out of a date you scrubbed to. */}
                      {!atNow?<button type="button" onClick={()=>windTo(dial?.end??Date.now())}>{say('worldReadingToday')}</button>:null}
                    </div>:null}
                    {/* THE ACTIVITY CARDS ARE GONE FROM THE PAGE (founder
                        ruling). Review and Talk with WAKA are destinations,
                        and destinations live behind the hamburger now — the
                        home page holds the reading, the character and the box
                        and nothing else. Neither feature was removed; both are
                        rows in `menuItems` below. */}
                    {/* WHAT IT RESTS ON. The same chain the sky shows under a
                        pattern, one layer up: the memories this sentence was
                        built from, each with the span that carried it at full
                        ink and the surround dimmed. Pressing one travels to
                        that memory in the field. */}
                    {/* THE PATTERNS IT STANDS ON, LIT BY WHO HOLDS THEM.
                        Full ink: you have answered this ground — a verdict, a
                        star. Dim: only the machine believes it. Light is the
                        only difference — no badge, no label, no count — and
                        pressing a ground opens the same ask row the sky
                        gives a pattern being read, because explanation and
                        correction belong one gesture apart: the dim ones are
                        the recalibration queue, and answering is the
                        existing verb, not a new control. */}
                    {here && posterAsk && posterGrounds.length > 0 ? (
                      <div className="jar-prov jar-prov--poster" data-jar-chrome="1">
                        <p className="jar-prov-lead jar-label">{say("worldStandingOn")}</p>
                        {posterGrounds.map((ground) => (
                          <div key={ground.id}>
                            {/* SAYING IT IN YOUR OWN WORDS, on the layer below
                                the board. `editing.ts` has implemented the
                                `signal` kind since it was written — the
                                request, the optimistic update, the 404
                                reload — and NOTHING CALLED IT. A whole branch
                                of a hook, complete and unreachable, because
                                the only way in was on the flat `/signals`
                                screen (2026-08-25).

                                It is the same act the board already offers on
                                its own entries, so it is the same shape: the
                                sentence becomes a field in place, and the row
                                under it says keep or leave. A pattern is a
                                claim about you; being able to correct its
                                words without leaving the world is the whole
                                point of it being here. */}
                            {editing.open?.kind === "signal" &&
                            editing.open.id === ground.id ? (
                              <>
                                <textarea
                                  className="jar-ground-edit"
                                  aria-label={say("worldPatternInYourWords")}
                                  value={editing.open.text}
                                  rows={2}
                                  autoFocus
                                  onChange={(e) => editing.retype(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") {
                                      e.preventDefault();
                                      editing.leave();
                                    }
                                  }}
                                />
                                <p className="jar-ask">
                                  <button
                                    type="button"
                                    disabled={editing.open.saving}
                                    onClick={editing.keep}
                                  >
                                    {editing.open.saving ? say("worldSaving") : say("worldSave")}
                                  </button>
                                  <span aria-hidden="true"> · </span>
                                  <button type="button" onClick={editing.leave}>
                                    {say("worldLeaveIt")}
                                  </button>
                                </p>
                              </>
                            ) : (
                              <button
                                type="button"
                                className={
                                  /* CONTESTED WAVERS BETWEEN THE TWO INKS.
                                     Light is the only meaning channel, so an
                                     unarbitrated dispute is a light that
                                     cannot settle — pulling between the
                                     answered ink and the dim, the way the
                                     two statements pull. The verdict row one
                                     press away is the arbitration itself
                                     (lib/contested-pairs.ts): yes and not-
                                     true both settle the pair, so the state
                                     and its exit are one gesture apart. */
                                  ground.contested
                                    ? "jar-ground jar-ground--contested"
                                    : ground.answered
                                      ? "jar-ground jar-ground--answered"
                                      : "jar-ground"
                                }
                                aria-label={
                                  ground.contested
                                    ? `${ground.statement.replace(/[.!?。]\s*$/, "")}. ${say("worldContested")}`
                                    : undefined
                                }
                                onClick={() =>
                                  setGroundAsk((cur) => (cur === ground.id ? null : ground.id))
                                }
                              >
                                {ground.statement}
                              </button>
                            )}
                            {groundAsk === ground.id ? (
                              <p className="jar-ask">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGroundAsk(null);
                                    sayVerdict(ground.id, "true", undefined, ground.contested, ground.statementRevision);
                                  }}
                                >
                                  {say("worldYes")}
                                </button>
                                <span aria-hidden="true"> · </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGroundAsk(null);
                                    sayVerdict(ground.id, "not_true", undefined, ground.contested, ground.statementRevision);
                                  }}
                                >
                                  {say("worldNotTrue")}
                                </button>
                                <span aria-hidden="true"> · </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGroundAsk(null);
                                    editing.begin("signal", ground.id, ground.statement);
                                  }}
                                >
                                  {say("worldSayItInMyWords")}
                                </button>
                                {/* and the way back out of that, in the same
                                    row and only once there is something to
                                    hand back. Asked twice, like the board's,
                                    because releasing words lets the generator
                                    reword or retire them from the next pass. */}
                                {ground.locked ? (
                                  releasingGround === ground.id ? (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="jar-board-warn">
                                        {say(RECEIPTS.releaseOffer.messageKey)}
                                      </span>
                                      <span aria-hidden="true"> · </span>
                                      <button
                                        type="button"
                                        onClick={() => releaseGround(ground.id)}
                                      >
                                        {say("worldHandItBack")}
                                      </button>
                                      <span aria-hidden="true"> · </span>
                                      <button
                                        type="button"
                                        onClick={() => setReleasingGround(null)}
                                      >
                                        {say("worldLeaveItAsItIs")}
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <button
                                        type="button"
                                        onClick={() => setReleasingGround(ground.id)}
                                      >
                                        {say("worldHandItBack")}
                                      </button>
                                    </>
                                  )
                                ) : null}
                              </p>
                            ) : null}
                            {verdictReceipt?.id === ground.id ? (
                              <p className="jar-ask">
                                <span className="jar-receipt">{verdictReceipt.text}</span>
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {here && posterAsk ? (
                      posterChain.length > 0 || posterReviewSignalIds.length > 0 ? (
                        /* THE SAME ROOM THE SKY OPENS. These rows travelled
                           too — press one and the camera left headquarters
                           for the field — and they were clipped the same way.
                           One object, two entrances. */
                        <div className="jar-prov jar-prov--poster" data-jar-chrome="1">
                          <button
                            type="button"
                            className="jar-prov-lead jar-prov-open jar-label"
                            onClick={() => {
                              setProvPick(null);
                              setProv({ lead: c.text ?? "", rows: posterChain,reviewSignalIds:posterReviewSignalIds });
                            }}
                          >
                            {say("worldBuiltFrom")}
                          </button>
                        </div>
                      ) : (
                        /* the honest empty: a sentence with no chain is a
                           sentence somebody wrote by hand, and saying so is
                           more useful than an empty band */
                        <div className="jar-prov jar-prov--poster" data-jar-chrome="1">
                          {/* THE LABEL NAMES WHAT THIS IS; IT DOES NOT REPEAT
                              WHAT IT SAYS. Founder, on a screenshot of this
                              band: "has duplicatives + i dont get what it
                              means."

                              Both halves were true. When a reading's support
                              had changed, this printed
                              `worldReadingSupportChanged` — "This reading
                              needs another look." — in the uppercase label
                              register, with the SAME sentence set directly
                              beneath it as the statement. One string, twice,
                              in two voices, which reads as a stutter rather
                              than as emphasis. Somebody had already noticed
                              half of it: the branch further down suppresses
                              the same repeat in the other place it could
                              happen, and stopped there.

                              And a status is not a provenance. This band's
                              job is to say where the sentence came from —
                              by hand, or from the chain above it. "Needs
                              another look" is a state of the reading, and
                              the sentence below is already carrying it. */}
                          <p className="jar-prov-lead jar-label">{say("worldWrittenByHand")}</p>
                        </div>
                      )
                    ) : null}
                    {/* THE WAY UP IS NOT UNDER THE THING YOU ARE READING.
                        This line used to sit here, beneath the ambition —
                        which put the page's only "there is more above you"
                        BELOW the sentence you had already got to, pointing
                        down to say up. It is fixed chrome at the top edge
                        now; see `.jar-overhead`. */}
                    {/* THE BOARD'S OWN VERBS — and this is what makes the
                        layout an instrument rather than a display.

                        Until now the poster was whatever the server had
                        written, and there was no way to touch it. You could
                        save a memory and answer a pattern, and then nothing
                        moved. Every knowledge surface worth opening is
                        something a person OPERATES; this is the smallest set
                        of verbs that makes this one operable.

                        Only your own wall. A room's board changes by proposal
                        and affirmation, an agent's board is the agent's own
                        account of itself, and neither is edited from here. */}
                    {/* THE POSTER, IN YOUR OWN HAND. Editing an entry locks it,
                        so the board keeps updating what it rests on and never
                        rewrites the sentence again. */}
                    {w.kind === "self" && editing.open?.kind === "entry" ? (
                      <div className="jar-reflect" data-jar-chrome="1">
                        <textarea
                          className="jar-reflect-box"
                          rows={3}
                          autoFocus
                          value={editing.open.text}
                          onChange={(e) => editing.retype(e.target.value)}
                        />
                        <p className="jar-ask">
                          <button type="button" disabled={editing.open.saving} onClick={editing.keep}>
                            {editing.open.saving ? "…" : say("worldKeepTheseWords")}
                          </button>
                          <span aria-hidden="true"> · </span>
                          <button type="button" onClick={editing.leave}>
                            {say("worldLeaveIt")}
                          </button>
                        </p>
                      </div>
                    ) : null}
                    {w.kind === "self" && undrop ? (
                      <p className="jar-ask jar-ask--after" data-jar-chrome="1">
                        {/* the dismissal's receipt rides beside its undo —
                            reversible is part of the law being stated */}
                        <span className="jar-receipt">{say(RECEIPTS.dismissed.messageKey)}</span>
                        <span aria-hidden="true"> · </span>
                        <button type="button" onClick={restoreLead}>
                          {say("worldPutItBack")}
                        </button>
                      </p>
                    ) : null}
                    {/* WHAT YOU MAY DO ABOUT IT, ONLY ONCE YOU HAVE ASKED.
                        Four verbs sat permanently under the ambition, so the
                        resting page was a sentence with a toolbar under it —
                        furniture, which this layout does not have. They fold
                        into the poster's own press, beside the grounds and
                        the history, because "where did this come from" and
                        "change it" are the same conversation. A read in
                        progress keeps them mounted regardless: a control that
                        vanished mid-work would take its own progress report
                        with it. */}
                    {/* NOT `besidePrincipleRead`: PrincipleRead's failure line
                        and its Try again live in the sky, not on this board,
                        so a principles failure must not hide the only Retry
                        a person on the board can see. */}
                    {here && w.kind === "self" && !offline && !readingMessage ? (
                      <ReadingPausedNotice state={readingPaused} locale={locale} canRetry={auth?.profile?.type !== 'agent'} />
                    ) : null}
                    {here && w.kind === "self" && !offline && !lead && readingMessage ? (
                      <p className="jar-board-acts jar-reading-status" role="status" data-jar-chrome="1">
                        {readingMessage === "worldReadingSupportChanged" ? null : say(readingMessage)}
                        {!readingRefresh.busy && (readingCheckFailed || readingChecking || topOfMind?.supportChanged || readingRefresh.canResume || ["error", "failed", "unknown"].includes(readingRefresh.phase)) ? (
                          <button className="jar-board-act" type="button" disabled={readingChecking}
                            onClick={() => readingCheckFailed ? verifyReadingRef.current(true) : void readingRefresh.start()}>
                            {say(readingCheckFailed || readingChecking ? "worldReadingCheckAgain" : readingRefresh.canResume ? "worldReadCheck" : "worldReadAgain")}
                          </button>
                        ) : null}
                      </p>
                    ) : null}
                    {/* ────────────────────────────────────────────────────
                        WHAT A PERSON WANTS TO DO WITH A SENTENCE ABOUT
                        THEMSELVES IS ANSWER IT.

                        Founder, on a screenshot of this block: "Just changing
                        the text and removing duplicate is not enough. Just
                        rethink the full interaction here. When the user looks
                        at this top of mind, what would they want to do? How
                        would they want to do that interaction? This is
                        definitely not the right way."

                        WHAT WAS HERE: `Write a new one` · `Keep on top` ·
                        `Edit wording` · `Not this` — and every one of them is
                        a way to MAINTAIN THE ARTIFACT. Regenerate it, pin it,
                        retype it, discard it. Not one of them is a way to
                        RESPOND TO THE OBSERVATION, which is the only thing
                        that actually happens in a person's head when they
                        read a sentence claiming to describe them. The
                        reaction is involuntary and immediate — "...is that
                        me?" — and the surface handed it a filing cabinet.

                        THE RIGHT INTERACTION WAS ALREADY IN THE PRODUCT, two
                        hundred pixels below this one. The creature's claim
                        asks a statement and offers three peer answers, one of
                        which opens a field to say what is closer
                        (then `jar-char-claim-answers`, and `setCorrecting`
                        under "not true"; both have since gone, the answers
                        to a sideways slip). Two sentences about you were on one
                        screen asking for the same thing in two different
                        languages, and the one nobody complained about is the
                        one that asks a question.

                        So this is that model transposed, not a new invention:

                          Yes       it holds — `holdLead`, settles at once
                          Not quite opens the field — `editing.begin`, the
                                    same shape as the claim's "not true"
                          Not me    `dropLead`, settles at once and stays
                                    undoable through `undrop` below

                        AND THE MAINTENANCE VERBS DO NOT DISAPPEAR, THEY STOP
                        PRETENDING TO BE ANSWERS. "Write a new one" is now
                        beside the line that reports the reading has fallen
                        behind — a remedy belongs next to the complaint it
                        answers, not in a row of replies to a question it is
                        not an answer to. "Hand it back to WAKA" only exists
                        once you have written the sentence yourself, which
                        makes it a fact about this sentence rather than a
                        response to it, so it goes to the same quiet line.

                        AT REST THE BLOCK IS ONE LINE: the question. Four
                        permanent verbs made "a sentence with a toolbar under
                        it — furniture, which this layout does not have", and
                        that objection still stands; a question is not
                        furniture, it is the shortest possible statement of
                        what the surface is for. Pressing the sentence has
                        been how you open it since 2026-08-24; now the thing
                        it opens is an answer rather than an inventory.
                        ──────────────────────────────────────────────────── */}
                    {here &&
                    w.kind === "self" &&
                    !offline &&
                    lead && !lead.from &&
                    !editing.open &&
                    /* `board.step !== "rest"` stays: a confirmation already in
                       flight must not be hidden out from under the person who
                       started it. */
                    (posterAsk || board.step !== "rest") ? (
                      <div className="jar-board-acts" data-jar-chrome="1">
                        {readingRefresh.busy ? (
                          <span className="jar-board-act" role="status">{say(readingMessage ?? "worldReadingNow")}</span>
                        ) : board.step === "asking" ? (
                          <>
                            {/* WHAT WILL CHANGE, BEFORE IT CHANGES. Frostpunk's
                                first game commits and then judges; its second
                                previews the consequence at the moment of the
                                vote, and that is the whole difference in how
                                fair the two feel. Regeneration rewrites the
                                board from the signals as they now stand, so
                                the sentence names exactly that. */}
                            <span className="jar-board-warn">
                              {say("worldBoardRereadWarn")}
                            </span>
                            <button
                              type="button"
                              className="jar-board-act"
                              onClick={rebuildBoard}
                            >
                              {say("worldReadAgain")}
                            </button>
                            <button
                              type="button"
                              className="jar-board-act"
                              onClick={() => setBoard({ step: "rest" })}
                            >
                              {say("worldLeaveItCap")}
                            </button>
                          </>
                        ) : (
                          <>
                            {/* ── THREE VERBS, AND THEY ARE MAINTENANCE ON PURPOSE ──
                                Founder, on the "Is this you? / Yes / Not
                                quite / Not me" this replaces: "weird... for
                                now maybe just let user either edit it or
                                remove it and ask it to reread."

                                WHY IT WAS WEIRD, which is worth recording
                                because the general rule it bends is a good
                                one. Law 11 says the controls under a sentence
                                about a person must let them ANSWER it. That
                                is right when WAKA wrote the sentence. This
                                sentence says WRITTEN BY HAND directly above
                                these buttons — the person wrote it
                                themselves — and asking somebody to confirm
                                their own words is not a question, it is a
                                tic. The law holds; the surface it was applied
                                to turned out to be two surfaces wearing one
                                set of verbs.

                                AND THE PAGE GETS ITS ONE ASK BACK. The
                                creature's claim is four inches below this and
                                asks a real question. Two answer rows on one
                                screen is what "this page is trying to do too
                                much at once" looked like, and suppressing
                                only the RESTING invitation left both of them
                                up the moment anybody pressed the statement.
                                Maintenance verbs do not compete with a
                                question, so now only one thing on the page
                                asks anything.

                                THE RICHER ANSWER, NOT BUILT because "for
                                now" was the instruction: ask "Is this you?"
                                only when the reading is WAKA's own, and offer
                                these three when it is yours. The data is
                                already here — `lead.locked` and the hand/
                                chain provenance band above both know which it
                                is. */}
                            <button
                              type="button"
                              className="jar-board-act"
                              onClick={() => editing.begin("entry", lead.id, lead.body)}
                            >
                              {say("worldEditWording")}
                            </button>
                            <button
                              type="button"
                              className="jar-board-act"
                              onClick={() => dropLead(lead)}
                            >
                              {say("worldRemoveLower")}
                            </button>
                            {/* SHARE IS NOT AN ANSWER, AND IT SITS WITH THE
                                MAINTENANCE ON PURPOSE. Law 11's worry is two
                                rows asking the person something on one page;
                                this row asks nothing. It is home, taken as a
                                picture, with the line in WAKA's bubble. */}
                            {storageScope && !offline && sendHome ? (
                              <button
                                type="button"
                                className="jar-board-act"
                                onClick={sendHome}
                              >
                                {say("worldShare")}
                              </button>
                            ) : null}
                            {/* THE QUIET LINE: facts about this sentence, and
                                the remedies for them. Never answers. */}
                            {/* ALWAYS MOUNTED, not only when the reading has
                                fallen behind. A first pass gated this whole
                                line on `readingMessage || boardToast ||
                                lead.locked`, which reads fine and means that
                                asking for a new sentence is only possible
                                once WAKA has decided one is needed — the
                                person loses the verb precisely when they are
                                content enough with the reading to want to
                                push on it. The STALENESS LINE is conditional,
                                because it reports something; the remedy is
                                not, because it is a thing you may want. */}
                            <>
                                {readingMessage || boardToast ? (
                                  <span className="jar-board-warn" role="status">
                                    {readingMessage ? say(readingMessage) : boardToast}
                                  </span>
                                ) : null}
                                {/* "REFRESH READING" -> "WRITE A NEW ONE", because
                                    the name was the defect and not the verb.
                                    Founder: "i dont get what these 4 options
                                    mean." "Refresh" is what you do to a web
                                    page — it describes a mechanism rather than
                                    the thing that happens, which is that WAKA
                                    writes you a new sentence from what you have
                                    saved since.

                                    It stays mounted whether or not the reading
                                    has fallen behind: an earlier attempt at
                                    tidying this REMOVED the verb and orphaned
                                    the confirm step above, leaving a branch
                                    nothing could open. */}
                                <button
                                  type="button"
                                  className="jar-board-act"
                                  disabled={readingChecking}
                                  onClick={() => readingCheckFailed ? verifyReadingRef.current(true)
                                    : readingRefresh.canResume ? void readingRefresh.start() : setBoard({ step: "asking" })}
                                >
                                  {say(readingCheckFailed || readingChecking ? "worldReadingCheckAgain" : readingRefresh.canResume ? "worldReadCheck" : "worldWriteANewOne")}
                                </button>
                                {/* Only exists once the sentence is yours, so
                                    it is a fact about the sentence and not a
                                    reply to the question above. */}
                                {lead.locked ? (
                                  entrusting === lead.id ? (
                                    <>
                                      <span className="jar-board-warn">
                                        {say(RECEIPTS.releaseOffer.messageKey)}
                                      </span>
                                      <button
                                        type="button"
                                        className="jar-board-act"
                                        onClick={() => entrustLead(lead.id)}
                                      >
                                        {say("worldHandItBackCap")}
                                      </button>
                                      <button
                                        type="button"
                                        className="jar-board-act"
                                        onClick={() => setEntrusting(null)}
                                      >
                                        {say("worldLeaveItAsItIsCap")}
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      className="jar-board-act jar-star-act"
                                      title={say(RECEIPTS.starHeld.messageKey)}
                                      onClick={() => setEntrusting(lead.id)}
                                    >
                                      {say("worldHandItBackToWaka")}
                                    </button>
                                  )
                                ) : null}
                            </>
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {/* A calm empty sky still exists to be climbed into: one
                    whisper, a section above the ambition. */}
                {/* THE GAP BETWEEN KEEPING AND SEEING, SAID HONESTLY.
                    Somebody's first day here is: save a thought, then nothing.
                    Patterns are made of RECURRENCE — the server promotes one
                    once three separate memories stand behind it — so a new
                    archive can sit silent for days while working perfectly.
                    Silence in that window reads as broken, and "keep
                    collecting" reads as a scold. Saying what the machine is
                    actually waiting for is both truer and kinder, and it is
                    the one sentence that makes the first week make sense. */}
                {/* THE "NOTHING IS FORMING YET" LINE WENT WITH THE SKY. It
                    explained an empty place above the wall; there is no place
                    above the wall now, and a sentence about the absence of
                    something a person can no longer see is worse than
                    silence. The poster already says what an empty wall means,
                    which is the one line that has to survive. */}
                {/* An empty wall is a beginning, not a fault — and the way it
                    fills is stated, because the person is trying to decide
                    whether to delegate and the honest answer is "you cannot
                    decide yet".

                    ONCE, THOUGH. Where the poster is already standing in for
                    an absent ambition — "I haven't formed anything yet" — the
                    wall has said this, and a second sentence saying the same
                    thing in a different voice and a different place is the
                    duplicate the founder caught on the agent wall. So this
                    line exists only when nothing above it spoke. */}
                {/* AN EMPTY WALL OF YOUR OWN SAYS NOTHING NOW.
                    This used to draw a three-slot scaffold — an empty circle
                    beside "everything you keep", "a pattern, once something
                    recurs", "what it all comes to" — arguing that an empty
                    page describes absence while an unfilled SHAPE invites
                    filling, after Obra Dinn's named-but-blank fates and
                    Dirtmouth's visible closed doors.

                    The argument is good and this was the wrong shape for it.
                    Those references work because the book and the town ARE the
                    interface; here the interface is a world with a sky, a
                    headquarters and a field, and the scaffold was a centred
                    list floating over it. It taught a shape the product does
                    not have, and the first capture then contradicted it.

                    It also assumed a first run it never checked for. The class
                    was `jar-first`, but the condition was only "no top of mind
                    and no inspirations" — so it fired for anyone who emptied a
                    wall they had been keeping for months, and read as being
                    put back into onboarding.

                    Removed on the owner's call, having looked at it against a
                    real emptied wall. An empty wall now renders as the world
                    with nothing in it, which is the honest picture. Agent
                    walls and rooms keep their own sentence below: those say
                    what the machine or the room is waiting FOR, which is
                    information, not scaffolding. */}
                {/* AND THE ROOM'S SENTENCE GOES TOO (founder, 2026-08-25:
                    "dont show this"). The reasoning above held while the room
                    could not say anything for itself; it says what it is
                    waiting for through its own poster now, and a second voice
                    saying the same thing in a different register on the same
                    empty wall is the duplicate this note was already written
                    against. An agent keeps its line: an agent that has been
                    given nothing genuinely is waiting on YOU, and that is a
                    fact about what to do next rather than a description of
                    the emptiness. */}
                {ready && c?.empty && !c?.formingAlt && w.kind === "agent" &&
                  agents?.some(a => a.agent.id === w.id && a.inspirationTotal === 0 && !a.direction.current) ? (
                  <p className="jar-wall-empty">
                    {say("worldAgentEmptyGive")}
                    {/* STRIPPED: the line explaining that the agent fills
                        this wall itself. The creature's own line stays.
                        Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */}
                  </p>
                ) : null}
                {/* THE EDGE OF THE WORLD, AND WHAT IS BEYOND IT.
                    Making a room and adding an agent both mean "a new column
                    appears", so they belong where the columns run out — you
                    reach them by walking to the end rather than by opening a
                    menu. It only shows on the wall that IS the end, in each
                    direction, so it is never a control sitting around. */}
                {/* A WORLD HELD STILL SAYS SO, AND SAYS IT WHERE YOU CAN UNDO IT.
                    The preference persisted with no visible state and no
                    control in the layout, so anybody who pressed it once was
                    left with a companion that no longer walked, leaned, bobbed
                    or answered — and nothing on screen explaining why. A
                    setting that can freeze everything must never be invisible.
                    Only shown when the PAGE is holding it: a system-level
                    reduced-motion preference is not ours to argue with. */}
                {/* It sits AT THE EDGE, hard against the margin it is talking
                    about, in the quiet label register — a signpost where the
                    layout runs out, not a sentence in the middle of the room.
                    Centred under the poster it read as a statement about your
                    ambition, which it is not. */}
                {/* The two create rails that hung in these margins are gone
                    (founder, 2026-08-24). Making a room and adding an agent
                    both mean "a new place appears on the axis", and the axis
                    is along the bottom — so they are a `+` at the end of it,
                    beside the places they would join, instead of two words
                    printed sideways down the sides of the world. */}
              </div>
            );
          })}
          {/* THE COMPANION'S OWN ROW IS GONE. It was a second line of words
              under the mouth, which made tapping the creature a way to ADD a
              layer to a page that already had too many. What it said now
              arrives in the mouth's own slot, in the resting phrase's place —
              same words, same face, one row fewer. */}

          {/* ---- THE LENS lived here ----
              Excised while half-built: the control existed but nothing read
              it — no styling, and the per-orb haze it was meant to drive
              (`Ball.lens`) was never written from it, so it filtered nothing.
              The field field and the derive side survive for the rebuild. */}

          {/* THE WAYS OUT ARE NOT ADVERTISED HERE ANY MORE.
              A neighbouring wall's name used to wait at each margin — "‹ DEMO
              AGENT" down the left edge of the home screen, a caret and a name
              offering a walk sideways into an agent's wall or a room's.
              Founder: "we're going to get rid of the rooms and agent related
              stuff for now."

              The walls themselves are untouched: the columns still exist, the
              camera still travels them, and /w/:wall still answers. This is
              the same ruling page-menu.ts already applied to the menu — they
              are not destinations the product OFFERS, so nothing on the
              screen the product opens on points at one. */}
        </div>
      ) : null}

      {/* The capture entry stays in the world; the native composer owns input,
          focus and scrolling above it. Files and words share one save intent. */}
      {phase === 'ready' ? <>
        <div ref={measured.mouth} className="jar-mouth" role="main" data-jar-chrome="1" {...behind}>
          {/* THE RESTING BAR IS GONE. Founder: "rather than clicking on save
              a thought, can we just make clicking on the character..." — so
              the box only exists once somebody has asked for it, and the
              asking is the creature's bubble. The slot still renders while
              the composer is open, because that is where the composer lives;
              it simply has nothing to show at rest. The ruling that saving is
              never more than one gesture away is intact: pressing the
              creature IS the gesture. */}
          {/* INERT WHEN IT IS NOT OFFERED, AND "CLOSED" IS NOT OFFERED.
              `--closed` and `--away` both draw the slot at `opacity: 0` with
              `pointer-events: none`, which stops the mouse and does nothing
              at all to the keyboard. So the three controls inside it — the
              field, the microphone and the send — stayed in the tab order on
              every screen in the product: on the home screen they were tab
              stops 2, 3 and 4, and pressing Enter on a box nobody can see is
              the invisible half of Law 8. `pointer-events: none` is a mouse
              statement; `inert` is the one that means "not offered". */}
          <div className={'jar-mouth-slot' + (atNow ? '' : ' jar-mouth-slot--away') + (mouthOpen ? '' : ' jar-mouth-slot--closed')} {...(!atNow || inField || inSky || !mouthOpen ? { inert: '' } : {})}>
          {/* A BOX, NOT A BUTTON (founder ruling). The resting state used to be
              a labelled button that opened a drawer, so keeping a thought cost
              a press before it cost a word, and a file had nowhere to land
              until the drawer was already open. This is the same entry as an
              actual field: type into it, paste into it, or drop a file on it,
              and the composer takes over mid-gesture with whatever you gave
              it already in hand. Nothing about the save path changed — the
              draft store, the upload queue and the save intent below are the
              ones that were already here. */}
          {/* THE COMPOSER, IN THE ANATOMY ITS PATTERN NAMES.
              Founder: use ChatComposerDrawer. Its documented shape is a frame
              holding a DRAWER above the body, a body carrying the input and a
              footer, a required primary action, and a status message outside
              the body — and the drawer's own job is "supplementary content
              such as attachments, context chips, or previews", collapsible
              behind a count when there is something to collapse.

              What was here was an input with chips loose underneath it and no
              send control at all: Enter was the only way to keep, which is a
              shortcut standing in for a button. The structure below is the
              pattern's, wearing this product's tokens. */}
          <div className="waka-composer">
            {!mouthOpen && inputMedia.length ? (
              <div className="waka-composer-drawer">
                <button
                  type="button"
                  className="waka-drawer-toggle"
                  aria-expanded={drawerOpen}
                  aria-label={say(drawerOpen ? 'worldKeepHideItems' : 'worldKeepShowItems')}
                  onClick={() => setDrawerOpen(value => !value)}
                >
                  <span className="waka-drawer-count">{inputMedia.length}</span>
                  <span>{formatMessage(locale, 'worldKeepItems', { count: inputMedia.length })}</span>
                </button>
                {/* Collapsed descendants are out of the keyboard's reach as
                    well as out of sight — the pattern is explicit that a
                    collapsed drawer hides its content from assistive
                    technology too, so this unmounts rather than hides. */}
                {drawerOpen ? (
                  <ul className="waka-drawer-items">
                    {inputMedia.map(item => (
                      <li key={item.id}>
                        <span>{attachmentLabel(locale, item.type, item.name)}</span>
                        <button
                          type="button"
                          aria-label={`${say('worldRemoveLower')} ${attachmentLabel(locale, item.type, item.name)}`}
                          onClick={() => composerDraft.setMedia(composerDraft.current.current.media.filter(row => row.id !== item.id))}
                        >
                          ×
                        </button>
                        {item.uploadError ? <small role="alert">{say('worldComposerUploadFailed')}</small> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            <div className="waka-composer-body">
              <textarea
                ref={element => { measured.mouthSpot.current = element; }}
                className="jar-mouth-rest jar-keep-box"
                rows={1}
                style={mouthOpen ? { visibility: 'hidden' } : undefined}
                value={draft}
                /* THERE IS NO DROP ON A PHONE. "Type, paste, or drop a file"
                   is desktop copy, and it was shipping to a device where a
                   third of it describes a gesture that does not exist. The
                   pointer query is the honest test — it asks whether this
                   input can drag, not how wide the window happens to be. */
                /**
                 * THE BOX SAYS WHAT IT IS FOR, AND THAT DEPENDS ON WHO YOU
                 * ARE BEING.
                 *
                 * Founder, on the agent's wall: "When I have my agent
                 * selected, I shouldn't be able to save inspiration. Instead,
                 * the text should say 'Ask my agent anything'." And on their
                 * own: "make this text say 'save an inspiration' or 'ask
                 * anything about my past inspirations' or something like
                 * that. Help me better write the sentence."
                 *
                 * "Type, paste, or drop — save it, or ask about it" named the
                 * input methods first and the point second. The two things a
                 * person can actually do lead now, and the methods are
                 * discovered by doing them, which is how they were always
                 * going to be discovered.
                 *
                 * On an agent's wall there is only one of the two. Saving
                 * into someone else's archive is not a thing this product
                 * does — your material is yours and its material is its own —
                 * so the box asks the only question available there, and the
                 * save beside it goes rather than sitting disabled. A control
                 * that can never work is not a control.
                 */
                placeholder={say(standingAsAgent ? 'worldKeepPlaceholderAgent'
                  : touchOnly ? 'worldKeepPlaceholderTouch' : 'worldKeepPlaceholderMine')}
                aria-label={say(standingAsAgent ? 'worldKeepPlaceholderAgent' : 'worldKeepPlaceholderMine')}
                aria-describedby="jar-keep-hint"
                onChange={event => { draftRef.current = event.target.value; setDraft(event.target.value); setCharSay(''); setMouthNote(''); }}
                onKeyDown={event => {
                  /* Enter keeps, Shift+Enter makes a line. The button below is
                     the primary action; this is the shortcut for it, not the
                     only way in. */
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void keepIt();
                  }
                }}
                onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
                onDrop={event => {
                  if (!event.dataTransfer.files.length) return;
                  event.preventDefault();
                  setCharSay('');
                  setDrawerOpen(true);
                  void addInspirationFiles([...event.dataTransfer.files]);
                }}
                onPaste={event => {
                  const files = pastedFiles(event.clipboardData);
                  if (!files.length) return;
                  event.preventDefault();
                  setCharSay('');
                  setDrawerOpen(true);
                  void addInspirationFiles(files);
                }}
              />

              {!mouthOpen ? (
                <div className="waka-composer-foot" id="jar-keep-hint">
                  {/* SPEAKING INTO IT (founder: "I want to have a button to
                      let someone speak into it"). It is the recorder that
                      already exists — the one the opened composer uses — and
                      it keeps the audio as an audio inspiration rather than
                      transcribing it into the field. A recording is the
                      material; a transcript is a reading of it, and this
                      product's whole shape is that readings are made later
                      from material kept as it arrived.
                      Absent, not disabled, where the browser cannot record:
                      a control that can never work is not a control. */}
                  {supportedRecordingType() ? (
                    <button
                      type="button"
                      className={`waka-composer-mic${recording.phase === 'recording' ? ' waka-composer-mic--on' : ''}`}
                      aria-label={say(recording.phase === 'recording' ? 'worldComposerStopRecording' : 'worldComposerRecord')}
                      aria-pressed={recording.phase === 'recording'}
                      disabled={recording.phase === 'requesting' || recording.phase === 'finishing' || !composerDraft.available
                        || (recording.phase === 'idle' && notepadRecordBlocked)}
                      onClick={() => { if (recording.phase === 'recording') void recording.stop(); else startNotepadRecording(); }}
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                        <rect x="5.6" y="1.6" width="4.8" height="8.2" rx="2.4"
                          stroke="currentColor" strokeWidth="1.3" fill="none" />
                        <path d="M3.2 7.6a4.8 4.8 0 0 0 9.6 0M8 12.4V14.4"
                          stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none" />
                      </svg>
                    </button>
                  ) : null}
                  {/* WHAT THE MICROPHONE IS DOING, AND WHAT WENT WRONG.
                      Founder: "speech to text not working."

                      It was working, in the sense that the code ran. What it
                      could not do was SAY anything: `error`, `notice` and
                      `seconds` were all computed by the hook and rendered by
                      nobody. So a refused permission, a browser that cannot
                      record, a disconnected microphone and a clip over the
                      size limit were four different failures that each
                      produced exactly one outcome on screen — nothing. The
                      button looked pressed and the product looked broken,
                      which is the same thing from the outside.

                      This repo states the rule it was breaking: never turn a
                      visible failure into a silent one. And the elapsed count
                      is here for the same reason — a recorder with no
                      running number is a control you have to trust rather
                      than one you can watch. */}
                  {recording.phase === 'recording' ? (
                    /* THE RUNNING COUNT IS FOR EYES (review): inside a live
                       region it was read out every second. "Recording" is
                       announced once, by a region that mounts empty. */
                    <span className="waka-composer-recording">
                      <span aria-hidden="true">{formatMessage(locale, 'worldComposerRecordingFor', { clock: clockWords(recording.seconds) })}</span>
                      <LiveWord text={say('worldComposerRecordingNow')} />
                    </span>
                  ) : null}
                  {recording.error || recording.notice ? (
                    <span className="waka-composer-recording-why" role={recording.error ? 'alert' : 'status'}>
                      {recording.error ? say(recording.error) : recording.notice ? say(recording.notice) : null}
                    </span>
                  ) : null}
                  {/* WHAT IS NOT IN THIS FOOTER ANY MORE.
                      "Enter to keep" — founder pointed at exactly this as the
                      example of a thing that is not 100% necessary. It was
                      also FALSE on a touch keyboard, where Enter makes a line,
                      and it described a shortcut for the button standing
                      beside it.
                      "Save inspirations with MCP" — a setup instruction,
                      printed under the box you type in every day. Setting up
                      an agent is a once-ever act and it belongs with the keys
                      that agent needs; it is on the settings page now, beside
                      them.
                      What is left is the action. */}
                  {/* TWO DESTINATIONS FOR ONE PIECE OF TEXT, AND THAT IS NOT
                      TWO FEATURES.

                      Founder, first: "how do we make that natural without
                      making the same component feel like it has like two
                      random features?" Then, looking at the built version:
                      "the fact that a single component is trying to achieve
                      two things of saving inspiration and chatting about
                      paths like inspiration, top of mind and principles
                      doesn't feel confusing — really think about how to best
                      design this."

                      THE ANSWER IS NOT A MODE. Asking you to declare
                      save-or-chat before typing classifies an intention you
                      have not formed, and the cost of that hesitation lands
                      on saving — the one act that must be free. Deciding
                      before you type is a mode; deciding after you type is an
                      action.

                      WHAT MAKES IT READ AS ONE CHOICE RATHER THAN TWO
                      FEATURES IS THE SHAPE. Three things do the work:

                      1. BOTH ARE ALWAYS HERE. The second one used to appear
                         the moment you typed a character, and a control that
                         materialises mid-sentence is the single clearest way
                         to tell someone a component has a hidden second job.
                         They are both present and both inert until there is
                         something to send; the footer never changes shape.
                      2. THEY SHARE A SHAPE AND SIT TOGETHER. A text link
                         beside a filled button reads as a feature parked next
                         to a feature. Two buttons of the same size in the
                         same group, one filled and one outlined, read as one
                         question — where is this going — with two answers.
                      3. THE MIC IS NOT ONE OF THEM. It is how you put words
                         IN, not where they go, so it sits at the far end,
                         away from the pair.

                      Keep is the filled one because keeping is what the
                      product is for and what the placeholder describes.

                      (Set aside for home's bar on 2026-12-26, "one box",
                      and withdrawn by the founder the next morning with the
                      bar's typing. It stands as written.)

                      NOT AUTO-DETECTED from a trailing "?" — an archive here
                      already holds "how do we ensure Korean is part of it?"
                      as a kept inspiration, so detection would misfire on
                      this product's own material. */}
                  <span className="waka-composer-where">
                    {/* ONE ACT ON AN AGENT'S WALL, AND IT IS A SEND.
                        Founder: "the one call to action should be... let's
                        just make it a send icon." Two worded buttons are a
                        choice between destinations; there is only one
                        destination here, so the control stops arguing for
                        itself and becomes the arrow every message box in the
                        world already uses. It keeps its name for anyone
                        listening rather than looking. */}
                    <button
                      type="button"
                      className={standingAsAgent ? 'waka-composer-send waka-composer-send--icon' : 'waka-composer-ask'}
                      disabled={talking || !draft.trim()}
                      aria-label={standingAsAgent ? say('worldComposerSendAria') : undefined}
                      onClick={() => { void talkAbout({ id: '', text: draft.trim() }); }}
                    >
                      {standingAsAgent ? (
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                          <path d="M2.2 8h11M8.6 3.2 13.4 8l-4.8 4.8" fill="none" stroke="currentColor"
                            strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : say(talking ? 'worldTalkOpening' : 'worldComposerAsk')}
                    </button>
                    {standingAsAgent ? null : (
                      <button
                        type="button"
                        className="waka-composer-send"
                        disabled={!draft.trim() && inputMedia.length === 0}
                        onClick={() => { void keepIt(); }}
                      >
                        {say('worldKeepSend')}
                      </button>
                    )}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Status sits OUTSIDE the body, as the pattern places it. */}
            {!mouthOpen && mouthNote ? (
              <p className="waka-composer-status" role="alert">{mouthNote}</p>
            ) : null}
          </div>
          </div>
          {/* WHAT THE COMPANION SAYS, UNDER THE COMPANION.
              These three — the save notice, the narration line and the keep
              receipt — used to live in the mouth's own slot, which was right
              under the chin at the time. The box moved to the bottom of the
              screen and they went with it, so the creature's own voice ended
              up printed under the text field, the length of the page away
              from the creature. They are its speech, so they sit where its
              mouth is: `--jar-mouth-top` is still written from the chin every
              layout pass, and it means the chin again. */}
          {/* THE CREATURE SPEAKS UPWARD.
              Founder: "I did like how clicking on the agent would make it
              speak something. So above the agent, let's have a speech bubble
              that makes the agent tell you something. And maybe have the
              agent start a conversation so you can dive deeper."
              Tapping it has always made it talk; what changed was that its
              line sat under the chin, in the same column as the claim, so
              one had to silence the other. A bubble over its head gives
              speech its own place and lets both be true at once.
              AND IT IS A WAY IN. What the creature just said is a subject —
              it is the only thing on screen that came from the product rather
              than from you — so it carries the door into a conversation
              about itself. */}
          {/* ═══ WAKA'S ASTERISK AT THE RIGHT, LEVEL WITH THE CREATURE
              (founder, 2026-11-28: whole and soft, the cut one was "so ugly
              and cut off"; a four-point spark from 2026-11-12) ═══
              Principles lie to the right, said with light alone: no arrow
              and no word (2026-11-20: "I don't want to say principles there").
              A press walks there, the same walk the creature's drag takes.
              ONLY ONCE THERE IS ONE (founder, 2026-12-19: "disable the star
              and going to the right to see principles when theres nothing").
              It was always there (2026-11-19, "yes always shown") and the walk
              ended on a page explaining how principles come; a door to an
              empty room is the one thing on an empty home that leads nowhere.
              The star, the drag right and the → key all wait for
              `holdsPrinciples`. */}
          {introSays && visit && homeChromeShown && atNowView && !backgroundHidden ? (
            <visit.IntroductionScene intro={intro} locale={locale} size={simApiRef.current?.creatureAt()?.size ?? 110} />
          ) : null}
          {homeChromeShown && atWall.kind === 'self' && !offline && holdsPrinciples && !(introSays && visit?.introOnHome(intro.stage) && intro.stage !== 'ended') ? (
            <button type="button" className="waka-principles-spark" aria-label={say('worldPrinciplesShortcut')}
              data-jar-chrome="1" data-jar-interactive="1" onClick={() => toPrinciples()}>
              {/* A line about principles makes the asterisk flare. */}
              {beckonLit.to === 'star' && beckonLit.n && Date.now() - beckonLit.at < 1700
                ? <span key={beckonLit.n} className="waka-principles-spark-beckon"><PrinciplesAsterisk /></span>
                : <PrinciplesAsterisk />}
              {/* No word on the page (founder, 2026-12-31: "remove text under the star"): it is the button's name, and
                  stands under the star for a pointer and the keyboard, as the bar's two marks have theirs. */}
              <span className="waka-principles-says" data-says={say('worldPrinciplesShortcut')} aria-hidden="true" />
            </button>
          ) : null}
          {/* ═══ WHAT WAS BROUGHT IN RISES INTO THE CREATURE (day one
              import) ═══ One light per save as it lands, from the bar up to
              the creature's middle (`--jar-char-mid`, the press target's own
              anchor), each from a little left or right of the bar's middle. */}
          {importLights.length ? (
            <div className="waka-import-lights" aria-hidden="true">
              {importLights.map(light => <span key={light.id} className="waka-import-light" style={{ ['--from-x' as string]: `${light.x}px` }} />)}
            </div>
          ) : null}
          {/* WHILE IT ASKS, THE CREATURE IS THE WAY OUT (founder, 2026-11-29):
              a press of it leaves the sitting as "Later" does, and it takes
              its glasses off as it goes. */}
          {!backgroundHidden && !mouthOpen && reviewing && !harvestWhy ? (
            <button type="button" className="jar-char-press" aria-label={say('worldReviewLeave')} title={say('worldReviewLeave')}
              data-jar-chrome="1" data-jar-interactive="1" onClick={leaveReview} />
          ) : null}
          {/* Taps change the invitation on this profile; dragging right
              still opens Principles. The release click after a drag is ignored. */}
          {!backgroundHidden && !mouthOpen && !reviewing ? (
            <button
              type="button"
              className={`jar-char-press${lit ? ' jar-char-press--lit' : ''}`}
              aria-label={say('worldCreatureSpeak')}
              title={say('worldCreatureSpeak')}
              aria-keyshortcuts="ArrowRight"
              data-jar-chrome="1"
              data-jar-interactive="1"
              onPointerDown={event => {
                creatureDragged.current = false;
                /* NOT WHILE REVIEWING, as → is not (the key handler above
                   already says `!reviewing`). On a phone a sideways swipe at
                   a card that began on the creature walked the world to
                   Principles mid-review, leaving "Exit review mode" in the
                   bar with no card under it (audit f2afcbe2, mob). */
                if (!atNowView || asking) return;
                creatureDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
                event.currentTarget.setPointerCapture?.(event.pointerId);
              }}
              onPointerUp={event => {
                const start = creatureDrag.current;
                creatureDrag.current = null;
                if (!start || start.id !== event.pointerId) return;
                const dx = event.clientX - start.x, dy = event.clientY - start.y;
                if (dx >= CREATURE_PULL && Math.abs(dy) < dx) { creatureDragged.current = true; if (holdsPrinciples) toPrinciples(); }
              }}
              onPointerCancel={() => { creatureDrag.current = null; }}
              onClick={event => {
                if (creatureDragged.current) { creatureDragged.current = false; return; }
                /* THE PRESS LIGHTS THE CREATURE ITSELF, not only this disc.
                   The canvas tap raises the loop's flare; this button sits
                   over the creature and takes the press first, so without
                   this the body never brightened on your own wall. Here and
                   not in `creatureSpeaks`, because the canvas tap calls that
                   too and has already raised its own flare. */
                pressFlareRef.current?.();
                creatureSpeaks(undefined, { at: event.detail ? { x: event.clientX, y: event.clientY } : null });
              }}
            />
          ) : null}
          {/* HOW MANY THINGS IT HAS TO SAY, AND WHICH ONE THIS IS. Founder
              meeting, 2026-11-20: "it's not very intuitive that you have to
              keep tapping on it and it changes the dialog." One dot per
              line a tap steps through, the current one lit, so the next
              tap reads as the next line before it is pressed. Light only.
              One line has no next, so it draws no dot (2026-12-26). And
              they come with the first line, not before it (`firstLineHeld`). */}
          {!backgroundHidden && !mouthOpen && !reviewing && atNowView && (!(firstLineHeld && !importRun) ) && homeChromeShown && promptLines.length > 1 ? (() => {
            return (
              <span className="jar-char-lines" data-jar-chrome="1" data-jar-interactive="1">
                {promptLines.map((kind, index) => <button key={kind} type="button" className="jar-char-line-go"
                  aria-label={formatMessage(locale, 'worldCreatureLine', { n: index + 1, count: promptLines.length })}
                  aria-current={kind === companionPrompt ? 'true' : undefined}
                  onClick={() => creatureSpeaks(kind, { fromUser: true })}>
                  <span className={kind === companionPrompt ? 'jar-char-line jar-char-line--on' : 'jar-char-line'} />
                </button>)}
              </span>
            );
          })() : null}
          <UnderWaka value={typedWay && !saveHelp ? null : underWaka}>
          {introSays && visit ? <visit.IntroductionBubble intro={intro} locale={locale} /> : null}
          {people && intro.stage === 'people' ? <people.PeopleDoor intro={intro} locale={locale} size={introSays && homeChromeShown && atNowView && !backgroundHidden ? simApiRef.current?.creatureAt()?.size ?? 110 : null}
            onLook={() => setMenuRound(was => ({ n: was.n + 1, startsAt: 'people' }))} onTalk={setTalkOpen} home={simApiRef} onAway={setCreatureOut} /> : null}
          {/* The preview rises on Say hello; the chat opens on Start a chat.
              Each is the person's own press answered, over the visit. */}
          {visit ? <><visit.IntroductionPreview intro={intro} locale={locale} /><visit.IntroductionChat intro={intro} locale={locale} /></> : null}
          {principleAsks && askedPrinciple ? (
            /* "IS THIS YOU?", in the reading's place (see `principleAsks`). */
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                <PrincipleQuestion key={askedPrinciple.id} row={askedPrinciple} locale={locale} profileId={askingProfileId} variant="bubble" onAnswered={reloadPrinciples} onYes={heardYes} onFrom={pageFrom(askedLine(askedPrinciple))} onward={afterYes(askedPrinciple)} onWords={hearTyped} />
              </span>
            </div>
          ) : null}
          {/* ═══ A SENTENCE OF YOURS, PICKED FROM YOUR DAY ══════════════
              The same slip and the same gesture as a reading — right keeps
              it, left lets it go — because the act is the same act: is
              this mine to hold. What differs is what
              happens next. A kept candidate becomes an ordinary save; a
              let-go one asks why, because a collector that only hears
              "no" cannot pick better tomorrow. */}
          {sittingAsks && harvestQueue[0] ? (
            /* NOT THE READING'S TONE, ON PURPOSE. Founder, 2026-10-15: type
               two needs "a very clear distinction" — these are what the
               agent thought mattered, not what WAKA reads in you. Since
               2026-12-27 the distinction is what is shown: the person's OWN
               WORDS as a save, under one line saying where it was noticed,
               where a reading is the creature's sentence. See `AgentPick`. */
            <AgentPick
              key={`harvest:${harvestQueue[0].id}`}
              id={harvestQueue[0].id}
              text={harvestQueue[0].text}
              /* WHERE IT CAME FROM, BY NAME. Founder, 2026-10-15: "lets say
                 sth like 'Inferred from your [claude/gpt/etc] MCP [date]'." */
              source={[
                toolName(harvestQueue[0].tool)
                  ? formatMessage(locale, 'worldHarvestInferred', { tool: toolName(harvestQueue[0].tool)! })
                  : say('worldHarvestInferredPlain'),
                agoWords(Date.parse(harvestQueue[0].createdAt), Date.now(), locale),
              ].join(' · ')}
              later={sittingLater}
              failed={charSay === say('worldHarvestKeepFailed') ? charSay : undefined}
              locale={locale}
              onAnswer={(answer) => {
                const candidate = harvestQueue[0]!;
                harvestLeavingRef.current.add(candidate.id);
                if (answer === 'keep') {
                  pickGoes.current = { since: sinceNow(), at: Date.now(), made: keepCandidate(candidate, candidate.text) };
                } else {
                  /* LET GO NOW; THE REASON IS A SECOND, OPTIONAL THOUGHT.
                     The decline lands on the swipe, so a closed tab or an
                     unanswered "why not" cannot leave the sentence waiting
                     to be asked again. The reason, if one comes, follows
                     it — the server takes one reason after a bare decline. */
                  void declineHarvest(candidate.id).catch(() => undefined);
                }
              }}
              onLeft={(answer) => {
                const candidate = harvestQueue[0]!;
                harvestLeavingRef.current.delete(candidate.id);
                const comesBack = harvestReturnRef.current.delete(candidate.id);
                /* From the queue as it is NOW, not as this render saw it:
                   a failed keep may have changed it during the trip. */
                setHarvestQueue((queue) => {
                  const rest = queue.filter((row) => row.id !== candidate.id);
                  return comesBack ? [candidate, ...rest] : rest;
                });
                /* Answered once the card has left: it is what they pressed, and stands until then. */
                if (answer === 'keep' && pickGoes.current && !comesBack) { const { made: goes, since, at } = pickGoes.current; setPicksGoing(n => n + 1); void goes.then(made => { setPicksGoing(n => n - 1); if (made) pickKept(made, since, at); }); }
                /* Why not is a page of its own, and the sitting is what holds it. */
                if (answer === 'not') { setReviewing(true); setHarvestWhy({ candidate, busy: false, failed: false }); }
              }}
            />
          ) : null}
          {sittingAsks && !harvestQueue[0] && claimQueue[0] && !saveHolds ? (
            /* ═══ A READING, ASKED IN THE BUBBLE (founder, 2026-12-27: "why
               not centered", "i also think this design can be prettier") ═══
               The creature says its sentence about the person where it
               says everything, and the answers are the bubble's foot: the
               form "Is this you?" already has (`PrincipleQuestion`, Law
               11). It was a dark card under the creature, its words set
               left, its answers at the card's two edges (`ClaimSlip`). */
            <ClaimSlip
              key={claimQueue[0].id}
              id={claimQueue[0].id}
              tone="reading"
              label={claimQueue[0].statement}
              /* "STILL" AND "ANYMORE" ONLY WHEN IT IS A SECOND ASKING.
                 Both words presume an earlier yes, and on a reading asked
                 for the first time there was none (audit f2afcbe2). A first
                 asking takes the founder's own earlier pair, "True" / "Not
                 true" (the 2026-10-11 card); a re-ask of an aged yes —
                 `askedAgain`, the founder's "is this still true?" — keeps
                 the pair written for it. */
              labelKeep={say(claimQueue[0].askedAgain ? 'worldStillTrue' : 'worldClaimTrue')}
              labelNot={say(claimQueue[0].askedAgain ? 'worldNotAnymore' : 'worldNotTrue')}
              savingLabel={say('worldReviewAnswerSaving')}
              failureLabel={say('worldReviewAnswerFailed')}
              /* NO CHAT DOOR ON THE CARD. Founder, 2026-10-15: "remove chat
                 about it under the claim." The card asks one thing — still
                 true or not anymore — so `labelChat`/`onChat` are left off,
                 which also drops the pull-down and ArrowDown into a chat.
                 (The "Say what's true" receipt after a no went too.) */
              later={sittingLater}
              /* A PRESS GOES DEEPER (founder, 2026-10-15: "user should be
                 able to click on the card to dive deeper"): the page of what
                 it stands on, all of it. */
              onOpen={pageFrom(claimLine(claimQueue[0]))}
              onAnswer={(answer) => {
                const claim = claimQueue[0]!;
                wakaFeels(answer === 'keep' ? 'me' : 'no'); answeredAt.current = sinceNow();
                /* Keep is `true`, not is `not_true`, filed now — a judgement
                   about yourself should not wait on a slip finishing its
                   trip. `partly` is not reachable from here; see the note
                   above. */
                return sayVerdict(claim.id, answer === 'keep' ? 'true' : 'not_true', undefined, claim.contested, claim.statementRevision) ?? false;
                /* NO RECEIPT AFTER A NO. There was one — "Noted. Say what's
                   true", a door into a chat under the slot — and the
                   founder took it out, 2026-10-15: "note * say whats true
                   instead -> remove this flow." The answer is filed; the
                   next card comes up. */
              }}
              onLeft={(said) => {
                /* ═══ THE SITTING ENDS ON SOMETHING ════════════════════
                   Every product that asks for a run of small judgements
                   terminates the run on a GIFT rather than a receipt:
                   Readwise's last card is a bonus highlight, Finch's pet
                   comes back with a story. WAKA's terminal beat is the
                   person's own top of mind coming back — the statement
                   band un-yields when this queue empties — and the line
                   before it answers what they said (2026-12-29; one thanks for
                   a yes and a no alike read as if neither had been heard).
                   Both are true of what is kept: a yes is stored and stands a
                   season before it is asked again (`CLAIM_REASK_DAYS`), a no
                   takes the sentence out of everything WAKA says (`signalRefused`). */
                /* By id and functionally: a refetch during the card's trip
                   must not be overwritten by the queue as it was before. */
                const answered = claimQueue[0]?.id;
                setClaimQueue((queue) => queue.filter((claim) => claim.id !== answered));
                /* Of those it asks: one that home is saying waits, and is not asked now. */
                if (!claimQueueRef.current.some((claim) => claim.id !== answered)) answeredAt.current?.say(say(said === 'keep' ? 'worldSittingYes' : 'worldSittingNo'));
              }}
            >
              {/* ASKED AGAIN, AND SAYS SO. Founder, 2026-10-15: "is this
                  still true? ... obviously things go outdated." A reading
                  you said yes to a season ago comes back; without this
                  line it would look like WAKA forgot you had answered. The
                  month is spoken, never printed as a number. It is the
                  bubble's quiet line over the sentence, where "Is this
                  you?" stands over a principle. */}
              {claimQueue[0].askedAgain ? (
                <span className="jar-char-bubble-of jar-pick-source">
                  {formatMessage(locale, "worldClaimAskedAgain", { month: monthTag(Date.parse(claimQueue[0].askedAgain.lastAnsweredAt), locale) })}
                </span>
              ) : <BubbleOf open={fromRow(locale, pageFrom(claimLine(claimQueue[0])))}>{say('worldPrincipleAsk')}</BubbleOf>}
              <AskWords text={claimQueue[0].statement} from={pageFrom(claimLine(claimQueue[0]))} />
            </ClaimSlip>
          ) : null}
          {/* ═══ LATER: THE WAY OUT OF A SITTING (founder, 2026-11-29,
              choosing it over the corner's X) ═══ Ask me another time.
              Nothing is answered; the card on screen stays due and is asked
              again in a later sitting. It is the quiet last answer in the
              bubble's foot now (`sittingLater`, 2026-12-27; it stood on a
              line of its own under the card). The creature, a press of it,
              Escape and the platform's back all leave the same way
              (`leaveReview`). */}
          {hereAlone && !stillHeld ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body"><span className="jar-char-bubble-reading"><BreathWords text={say('stillHere')} /></span></span>
              {/* The way to somebody who answers, for as long as home is still (2026-12-30): an hour after "아빠가 때려" it was gone. */}
              {saysHere ? <BubbleFoot row={{ helps: true, label: say('thereRow'), run: toSomebody }} /> : null}
            </div>
          ) : null}
          {!introSays && readingPlaceFree && !hereAlone ? (
            <>
              {/* NOT ON AN AGENT'S WALL. Founder, pressing the creature over
                  there and being offered "Feeling inspired? Save one.":
                  "when clicking on an agent you shouldn't prompt me to save
                  an inspiration — I shouldn't be saving it for my agent."

                  Right, and the product already knew: the keep box on an
                  agent's wall drops its save and asks the only question
                  available there, under the ruling "saving into someone
                  else's archive is not a thing this product does — your
                  material is yours and its material is its own", and the
                  note beside it, "a control that can never work is not a
                  control". That ruling was applied to the box and not to the
                  creature, which is the same wall offering two different
                  answers about whose archive you are standing in.

                  So the press is ABSENT there rather than inert — see the
                  press itself, which now stands outside this block. */}
              {/* ═══ WHAT THE CREATURE IS HOLDING UP ═══════════════════════
                  Three things, in this order, and the order is the whole
                  design:

                    you just pressed it  → the offer to write. Founder:
                                           "clicking on the character should
                                           just make it shine and bright, and
                                           change the speech bubble to
                                           'feeling inspired? save
                                           inspiration', and then a few
                                           seconds later come back to top of
                                           mind."
                    a reading exists     → the reading. It is the product's
                                           output; it should be the thing the
                                           creature is holding up.
                    nothing read yet     → "I haven't formed anything yet",
                                           said by the creature rather than
                                           printed across the middle of the
                                           screen. Founder, on the big centred
                                           version of that line with the
                                           bubble floating through it: "I
                                           haven't formed anything yet should
                                           be shown instead of the top of mind
                                           if it's not existing yet." It is a
                                           sentence about what the companion
                                           knows, so it belongs in the
                                           companion's mouth — and putting it
                                           there removes the collision at the
                                           same time.

                  THE PENCIL IS GONE. It was standing in for the empty state
                  ("I have nothing yet") and for the offer at once, which is
                  two jobs for a glyph that can only say one thing. Both now
                  have words. */}
              {/* NO BUBBLE AT ALL WHILE THERE IS NOTHING TRUE TO PUT IN IT.
                  An empty bubble over the creature's head would be a shape
                  saying "something belongs here", which is worse than air;
                  the press target above stays, so the offer is always one
                  press away whether or not anything is being held up.
                  AND NONE ON AN AGENT'S WALL WOUND BACK: the poster holds
                  that moment's reading there, and neither "on my mind right
                  now" nor "nothing formed yet" is true of a wall showing its
                  history (code review round 2, 2026-10-16). */}
              {(lead || agentSays || (bubbleHoldsTheLine && !(firstLineHeld && !importRun))) && !(standingAsAgent && (!atNow || agentBundleMissing)) ? (
                /* ═══ TWO WEIGHTS OF BUBBLE, AND ONLY TWO ═══════════════
                   Founder, with the reading beside an observation: "the
                   speech bubble that shows the top of mind versus everything
                   else should have slightly different visual. Let's keep the
                   current white one for the top of mind, but everything else
                   let's lower the opacity of this speech bubble a little bit
                   so it's differentiated."

                   The rule underneath it is the product's own: the top of
                   mind is the OUTPUT — the thing the whole machine exists to
                   write — and everything else the creature says is it
                   talking. One is a conclusion, the rest is weather. Full
                   white for the conclusion; the weather sits back.

                   `--aside` rather than `--dim`: it is not a disabled or
                   lesser control, it is a different register of speech, and
                   naming it for the state would invite the next person to
                   reach for it whenever a bubble felt loud.

                   THE SLOT TAKES THE WHITE, NOT THE READING. The first cut
                   of this keyed on whether a reading EXISTS — `lead ? '' :
                   aside` — which is a different rule and a worse one, and
                   the founder caught it on an account with no top of mind
                   yet: both bubbles came out quiet, so nothing stood out
                   from anything. "Keep the current white one for the top of
                   mind" is about the slot. This branch is the top-of-mind
                   slot whatever is in it — the reading, or the line saying
                   there is not one yet — and its prominence should not
                   flicker depending on whether the machine has written
                   anything. Everything else the creature says arrives
                   through `charSay`, which is always the lighter weight. */
                <div
                  className={`jar-char-bubble${(lead && !standingAsAgent) || agentSays ? ' jar-char-bubble--reading' : ''}`}
                  data-invites={standingAsAgent || agentSays ? undefined : lead ? 'chat' : hunch || importRun || askToImport || lineBack ? undefined : 'save'}
                  /* A NEW LINE, MET FOR THE FIRST TIME: one soft glow, said in
                     light alone (founder, 2026-12-26). */
                  data-new-line={leadGlows ? '' : undefined}
                  data-jar-chrome="1"
                  /* Both states of this bubble are pressable — a reading and
                     the empty line — so the flag is unconditional. */
                  data-jar-interactive="1"
                >
                  <span className="jar-char-bubble-body">
                    {(
                      /* THE READING IS A DOOR; THE EMPTY LINE IS NOT.
                         Founder: "the speech bubble should show its top of
                         mind at the moment. And the user can click on it to
                         go to a new page where the user can engage with it."
                         "I haven't formed anything yet" leads nowhere,
                         because there is nothing on the other side of it —
                         a control that opens an empty page is worse than no
                         control. */
                      /* ═══ WHAT IT SAYS IS THE DOOR, AND THE DOOR IS A CHAT
                         Founder, twice: "no matter what the character is
                         saying, clicking on what it says should open up a
                         chat. So even when user clicks on a top of mind, it
                         should open up a chat" — and then, pinning the one
                         exception: "except when it says 'feeling inspired,
                         save it', then that should open a new inspiration."

                         ONE RULE INSTEAD OF THREE. This bubble had a
                         different destination per sentence: the offer opened
                         the notepad, a reading opened `?open=reading`, and
                         the empty line opened nothing at all — so what
                         pressing the bubble did depended on which of three
                         states it happened to be in, and two of them were
                         unguessable. Now the sentence always leads into a
                         conversation ABOUT itself, and the one exception is
                         the one whose own words name a different act.

                         WHY A CHAT RATHER THAN THE READING PAGE. The reading
                         surface was built on "the user can click on it to go
                         to a new page where the user can engage with it",
                         and a chat is that sentence answered better: it is
                         where engaging actually happens, and the statement
                         arrives in it as the thing being talked about rather
                         than as a heading with controls underneath.

                         THE EMPTY LINE IS STILL NOT A DOOR. "I haven't
                         formed anything yet" has nothing on the other side
                         of it — a conversation seeded with a sentence about
                         having nothing to say is a worse first chat than no
                         chat, and a control that opens one is the "opens an
                         empty page" failure this branch already refused. */
                      /* ═══ AND EVERY BUBBLE ENDS IN A NAMED ACT ═══════
                         Founder: "all speech bubbles should have an action
                         at the end — such as 'add more inspiration', when
                         you click on it then it opens add new inspiration.
                         If there's a top of mind formed then say 'this is
                         my current top of mind' and then write the top of
                         mind, and then the agent should say 'should we
                         chat about it more?' or something like that."

                         THIS REVERSES "THE SENTENCE IS THE DOOR", and the
                         old note is kept below because its warning is
                         still the thing to design against: "a pill inside
                         a speech bubble is a dialog box with an OK in it."
                         What was wrong was not the reasoning but what it
                         was reasoning about. The whole bubble being
                         pressable is invisible — nothing says a sentence
                         can be pressed, and a reading and the empty line
                         went to DIFFERENT places with no way to tell. The
                         founder has been pressing a surface whose two
                         states look identical and behave differently.

                         SO THE ACT IS NAMED AND THE WARNING IS OBEYED: the
                         line underneath is set as speech, underlined, in
                         the creature's own voice — "Let's talk about it" —
                         rather than as a pill. It is the companion
                         offering, which is what it was always supposed to
                         read as, said out loud instead of implied.

                         AND THE READING SAYS WHAT IT IS. "This is what's on
                         your mind right now" above the words, because a
                         sentence appearing in a speech bubble with no frame
                         is something the creature SAID; with the frame it
                         is something it is showing you about yourself. The
                         founder asked for exactly this preamble. */
                      /* ═══ AND IT IS ONLY YOURS ON YOUR OWN WALL ══════
                         Founder, standing on their agent's wall and reading
                         their own reading back: "this is my top of mind, why
                         is my agent also showing it."

                         `lead` IS THE ACCOUNT'S READING, NOT THE WALL'S. It
                         comes from `loadPersonalReading`, keyed on
                         `storageScope.profileId`, so it is the same object
                         whichever wall you are standing on — and the bubble
                         printed it under "This is what's on your mind right
                         now" while the creature was wearing somebody else's
                         form. An agent that has formed nothing was showing
                         its owner's sentence as though it were its own.

                         THE EMPTY CASE WAS ALREADY RIGHT, which is what makes
                         this a miss rather than a decision: `restingWord`
                         branches on `standingAsAgent` and says the agent has
                         adopted nothing. Only the case where a reading EXISTS
                         was left unscoped, so the bug appears exactly when
                         the owner has a top of mind and the agent does not —
                         the common case, and the one nobody tests with.

                         THE REFRESH WAS ALREADY SCOPED TOO: the loop that
                         re-reads the reading returns early on
                         `atWall.kind !== "self"`. So the data layer and the
                         empty state both knew; only the sentence did not. */
                      (lead || notQuite?.save || notQuite?.guess) && !standingAsAgent && notQuite ? (
                        /* ═══ NOT QUITE, IN FRONT OF YOU (insight goal,
                           phase 4; canvas "Not quite") ═══ The line stays to be
                           looked at while the bar asks what is closer, then the
                           old line stands struck through while it rethinks
                           and the new reading takes its place when it lands. */
                        notQuite.phase === 'asking'
                          ? <>
                            <span className="jar-char-bubble-of">{nameWhileAsked(notQuite)}</span>
                            <span className="jar-char-bubble-reading">{notQuite.old}</span>
                          </>
                          : notQuite.phase === 'heard' ? <ReadingBubbleText key="heard" text={notQuite.closer!} old={notQuite.old} locale={locale} />
                          : null
                      ) : firstThinks && !standingAsAgent ? thinksOver(firstThinks) : lead && !standingAsAgent ? (
                        <>
                          {/* THE FIRST LINE HAS A NAME (founder, 2026-12-28: "first
                              speech bubble should be labeled in smaller text as
                              Top of Mind"), and only this one. It always is one:
                              a question is never first (`home-lines`). What it was
                              written from, the next question, Not quite, Edit and
                              Share are its page's (`entryLine`). */}
                          <ReadingBubbleText of={say(lead.from === 'principle' ? 'kindPrinciple' : 'worldTopOfMind')} heading key={atWall.kind === 'agent' ? atWall.id : 'human'} text={lead.body} comes={!lead.old && !saysHere} old={lead.old} locale={locale}
                            row={stillDays ? undefined : lead.from === 'principle' ? tryHere() ?? (leadPage ? pageRow(leadPage) : undefined) : entryRow(lead)} page={leadPage && !stillDays ? pageRow(leadPage) : undefined} still={stillDays} onWhole={leadPage ? () => openLine(leadPage) : undefined} />
                        </>
                      ) : agentSays ? (
                        /* ═══ AND ON ITS WALL, THE AGENT'S OWN ══════════
                           The scoping above kept your sentence off your
                           agent's wall, and nothing took its place: an agent
                           with a reading fell through to `restingWord`, so it
                           said "nothing adopted yet" over a top of mind the
                           server had returned (screenshot check, 2026-10-16).
                           Its line is the agent's LEAD — `direction.current`
                           on its own bundle, chosen by the same pinned-else-
                           first rule as your `lead` (see `agentSays`) — and
                           not the wall's `chrome`, which lands an effect late
                           (one render of YOUR sentence here) and holds the
                           dial's T rather than now. Framed in its own first
                           person, because the creature is wearing its form.

                           NO "LET'S CHAT ABOUT IT" HERE, on purpose.
                           `talkAbout` opens YOUR chat with the text as YOUR
                           opening message (`createConversation(profileId, …,
                           { content: kept.text })`), so the agent's "I keep
                           the version that…" would arrive as words you said.
                           Until a chat can quote a subject rather than speak
                           it, the honest bubble here has no act (code
                           review, 2026-10-16). */
                        <>
                          <span className="jar-char-bubble-of">{say('worldBubbleActAgentMine')}</span>
                          <ReadingBubbleText key={atWall.kind === 'agent' ? atWall.id : 'human'} text={agentSays} locale={locale} onWhole={() => openLine({ id: atWall.id, line: agentSays, saves: [] })} />
                        </>
                      ) : (
                        /* ═══ AND THE EMPTY LINE IS A DOOR AFTER ALL ═════
                           Founder: "this should say no top of mind formed
                           yet, add more inspirations. And then clicking on
                           that speech bubble should lead to new
                           inspiration. Don't say no reading."

                           It was the one state of this bubble that led
                           nowhere, on the argument that "a control that
                           opens an empty page is worse than no control" —
                           which was right about the page it used to open
                           (the reading, which did not exist yet) and wrong
                           about what the sentence is for. The line names a
                           thing the person can DO something about, and the
                           thing is saving another inspiration. A sentence
                           that asks for something and cannot be acted on is
                           the worse control.

                           SO THE BUBBLE'S RULE HAS EXACTLY ONE SHAPE NOW:
                           what the companion says is a door, and the door
                           is a chat about what it said — EXCEPT when what
                           it said names the act of saving, in which case it
                           is the notepad. The offer ("Feeling inspired?
                           Save it.") and this line are the two that name
                           it, and they go to the same place. */
                        importRun && !hunch && !standingAsAgent ? (
                          /* ═══ BRINGING THEM IN, THEN READING THEM (day one
                             import) ═══ A state, never a count. */
                          /* THAT THEY COME, AND THAT THEY ARE SAVED, IS IN WORDS (2026-12-30:
                             ten pictures were met with three lights and no word). The
                             reading is still drawn, not printed (founder, 2026-12-22,
                             "Reading them now…" among the "broken / ugly"). */
                          <span className="jar-char-bubble-reading waka-kept-doing">{importRun === 'bringing' ? say('worldImportBringing') : <>{say('worldBubbleKept')}
                            <span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span>
                            <span className="sr-only">{say('worldImportReading')}</span></>}</span>
                        ) : hunch && !lineBack && !standingAsAgent ? (
                          /* ═══ A HUNCH (insight goal, phase 3) ═══ See
                             `pollHunch`: asked, then answered in place. */
                          hunchStep?.phase === 'asking'
                            ? <><span className="jar-char-bubble-of">{say(hunch ? guessLabel(hunch) : 'worldHunchEarlyGuess')}</span><span className="jar-char-bubble-reading">{hunchStep.old}</span></>
                            : hunchStep?.phase === 'thinking' ? <>
                              <span className="waka-reading-old">{hunchStep.old}</span>
                              <span className="jar-char-bubble-reading"><BreathWords text={say('worldReadingRethinking')} /></span>
                            </> : <>
                                {/* ═══ AN EARLY GUESS (founder, 2026-12-26) ═══
                                    Before there is a top of mind, home says
                                    its first guess, and says that it is one:
                                    a single quiet label, then the sentence,
                                    in the lead's own shape. The one or two
                                    saves it rests on open on a press
                                    (2026-12-27), as the lead's do. */}
                                {/* Put right, it is their own words, and no guess. */}
                                {/* ALONE AT REST, AS THE TOP OF MIND IS
                                    (founder, 2026-12-27: "now two things to
                                    read"); the ⋯ at the foot shows them
                                    (2026-12-28). */}
                                <ReadingBubbleText key="hunch" of={say(guessLabel(hunch))} text={hunch.body} old={hunch.old} locale={locale}
                                  row={stillDays ? undefined : tryRow(hunch, saying => chatOnGuess(hunch, saying, true)) ?? (guessAsks(hunch.body) && !hunch.old && !offline ? { at: 'talk', chat: true, disabled: talking, ...guessLine(hunch).ask! } : guessMore(hunch) ?? pageRow(guessLine(hunch)))}
                                  page={stillDays ? undefined : pageRow(guessLine(hunch))} />
                              </>
                        ) : tentativeClaim && !lineBack ? (
                          /* ═══ "I MIGHT BE NOTICING" (design F3, from #463) ═══
                             No read yet, but a pattern is forming. The bubble
                             says it tentatively and the only acts are the
                             answer — Law 11: under a statement about you, the
                             controls answer it. Recorded through the same
                             `sayVerdict` the review uses; the card leaves the
                             queue with no page change. */
                          <>
                            {/* STRIPPED: the "I might be noticing" eyebrow;
                                Yes / Not really already make it a question.
                                Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */}
                            <span className="jar-char-bubble-of">{say('worldPrincipleAsk')}</span>
                            <span className="jar-char-bubble-all">
                            <AskWords text={tentativeClaim.statement} from={pageFrom(claimLine(tentativeClaim))} />
                              {answerFailed ? <span className="jar-char-bubble-of" role="alert">{say('worldReviewAnswerFailed')}</span> : null}
                            </span>
                            <BubbleActs>
                              <button type="button" className="jar-char-bubble-act" disabled={answering}
                                onClick={() => { void answerTentative(tentativeClaim, 'true'); }}>{say('worldBubbleYes')}</button>
                              <button type="button" className="jar-char-bubble-act" disabled={answering}
                                onClick={() => { void answerTentative(tentativeClaim, 'not_true'); }}>{say('worldBubbleNotReally')}</button>
                            </BubbleActs>
                          </>
                        ) : lineBack ? (
                          <>
                            <BubbleOf heading open={{ at: 'from', label: say('worldSaveRefusedOpen'), run: openLineBack }}>{agoWords(new Date(lineBack.at).setHours(0, 0, 0, 0), new Date().setHours(12, 0, 0, 0), locale)}</BubbleOf>
                            <span className="jar-char-bubble-reading waka-line-before" lang={textLang(lineBack.words)} {...wordsOpen(openLineBack)}>“{lineBack.words}”</span>
                            {tryHere() ? <BubbleFoot row={tryHere()!} /> : null}
                          </>
                        ) : askToImport ? (
                          /* ═══ THE ONE TIME ASK (day one import) ═══ After
                             the hunch and the forming pattern, which it never
                             stands in front of (`askToImport`); asked once,
                             and any answer gives the bubble back. */
                          <ImportAsk locale={locale} onPhotos={() => importPhotosRef.current?.click()} onWords={() => setMenuRound(was => ({ n: was.n + 1, startsAt: 'bring' }))}
                            onNotNow={() => answerImport('not_now')} />
                        ) : SECRET_ON && secret.stands ? (
                          <SecretAsk locale={locale} going={secret.going} onSee={secret.see} shape={kind => simApiRef.current?.shape(kind)}
                            alone={cohort.asked && cohort.seats.length === 0} onWrite={() => { secret.end(); startNewInspiration(); }} onLater={secret.end} />
                        ) : asksForFirst && !offline && storageScope ? (
                          <FirstAsk locale={locale} photos={importPhotosRef} onWrite={startNewInspiration} />
                        ) : restsQuiet ? <>
                          <span className="jar-char-bubble-reading"><BreathWords text={say('worldNothingToSayToday')} /></span>
                          <BubbleActs>
                            <button type="button" className="jar-char-bubble-act" onClick={() => importPhotosRef.current?.click()}>{say('worldFirstLastScreenshot')}</button>
                          </BubbleActs>
                        </> : <>
                          <span className="jar-char-bubble-reading"><BreathWords text={restingWord} /></span>
                          {/* NEVER ON THE AGENT. Founder, 2026-10-15: "you
                              cannot add inspiration for the agent mode. only
                              your agent can add inspiration. remove that as
                              an option for agent character at all times."
                              What an agent keeps arrives from the agent's own
                              work; the person standing on its wall cannot
                              write into it, so the offer would be a door to
                              a notepad that saves to somebody else. */}
                          {standingAsAgent ? (
                            <>
                              <span className="jar-char-bubble-of">{say('worldAgentEmptyHelp')}</span>
                              <BubbleActs>
                              </BubbleActs>
                            </>
                          ) : null}
                        </>
                      )
                    )}
                  </span>
                </div>
              ) : null}
            </>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && companionPrompt === 'broadcast' && leadSharedItem ? (
            <div className="jar-char-bubble" data-broadcast-bubble data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                <button
                  type="button"
                  className="waka-broadcast-bubble-btn"
                  data-act="open-broadcast"
                  onClick={() => navigate(`/lists/waiting?item=${encodeURIComponent(leadSharedItem.id)}`, { state: { from: '/' } })}
                >
                  <span className="jar-char-bubble-of" lang={textLang(leadSharedItem.groupName)}>
                    {leadSharedItem.groupName}
                  </span>
                  <span className="jar-char-bubble-reading" lang={textLang(leadSharedItem.body)}>
                    <BreathWords text={leadSharedItem.body} />
                  </span>
                  <BubbleActs>
                    <span className="jar-char-bubble-act">{say('broadcastBubbleOpen')}</span>
                  </BubbleActs>
                </button>
              </span>
            </div>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && companionPrompt === 'back' && brought ? (
            brought.back.kind === 'week' ? <WeekBack brought={brought} profileId={storageScope?.profileId ?? ''} locale={locale} onOver={() => creatureSpeaks('reading')} />
              : brought.back.kind === 'stayed' || brought.back.kind === 'alone' ? <WhatStayed brought={brought} locale={locale} onNew={openMouth} />
              : <BroughtBack brought={brought} locale={locale} onOver={() => creatureSpeaks('reading')} />
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && companionPrompt === 'refused' && refused ? (
            <div className="jar-char-bubble" data-refused data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                <span className="jar-char-bubble-reading"><BreathWords text={say('worldSaveRefused')} /></span>
                <BubbleActs>
                  <button type="button" className="jar-char-bubble-act" onClick={openStuck}>{say('worldSaveRefusedOpen')}</button>
                </BubbleActs>
              </span>
            </div>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && companionPrompt === 'principles' ? (
            <div className="jar-char-bubble" data-invites="star" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                {todaysPrinciple && ownPrinciple ? <ReadingBubbleText of={say('kindPrinciple')} text={ownPrinciple} locale={locale} row={stillDays ? undefined : tryHere() ?? pageRow(principleLine(todaysPrinciple))} page={stillDays ? undefined : pageRow(principleLine(todaysPrinciple))} />
                  : <><span className="jar-char-bubble-of">{say('kindPrinciple')}</span><span className="jar-char-bubble-reading"><BreathWords text={ownPrinciple} /></span></>}
              </span>
            </div>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && lineBehind ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">{behindThinks ? thinksOver(behindThinks) : <ReadingBubbleText of={say(lineBehind.from === 'principle' ? 'kindPrinciple' : lineBehind.old ? 'kindAlso' : KIND_OF[lineKind(lineBehind.body)])} key={lineBehind.id} text={lineBehind.body} old={lineBehind.old} locale={locale} row={(lineBehind.from === 'principle' ? tryHere() : undefined) ?? entryRow(lineBehind)} page={pageRow(entryLine(lineBehind))} />}</span>
            </div>
          ) : null}
          {bubbleFree && nearSaid ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                <ReadingBubbleText of={nearLabel(nearSaid)} key={nearKey(nearSaid)} text={nearSaid.near === 'save' && nearSaid.saves[0] ? comesToMind(nearSaid.saves[0], false, locale) : nearSaid.text} locale={locale} row={tryHere() ?? nearMore(nearSaid) ?? nearPage(nearSaid)} page={nearPage(nearSaid)} />
              </span>
            </div>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && companionPrompt === 'months' && monthsAsked ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                <ReadingBubbleText of={formatMessage(locale, 'worldAskedIn', { month: monthName(Date.parse(monthsAsked.askedAt), locale) })} key={monthsAsked.id} text={monthsAsked.closer ?? monthsAsked.sentence} old={monthsAsked.closer ? monthsAsked.sentence : undefined} locale={locale}
                  row={tryHere() ?? monthsPage(monthsAsked)} page={monthsPage(monthsAsked)} />
              </span>
            </div>
          ) : null}
          {bubbleFree && companionPrompt === 'home-screen' && screenOffer ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body"><HomeScreenOffer way={screenOffer} locale={locale} onHow={() => navigate('/home-screen')} /></span>
            </div>
          ) : null}
          {bubbleFree && companionPrompt === 'film' ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body"><FilmOffer locale={locale} onPick={() => { film.answered(); navigate(SEASON_FILM_PATH); }} onLater={film.answered} /></span>
            </div>
          ) : null}
          {bubbleFree && companionPrompt === 'last-night' && lastNight ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body"><LastNightLine body={lastNight.body} locale={locale} onOpen={() => navigate(`/together/c/${lastNight.groupId}/week`)} /></span>
            </div>
          ) : null}
          {bubbleFree && companionPrompt === 'notices' ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body"><NoticesOffer locale={locale} /></span>
            </div>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !charSay && !turning && !reviewing && companionPrompt === 'pair' && pairGame ? (
            <PairToFind key={pairGame.pair.own.id} game={pairGame} onPick={pickPair} onAway={() => creatureSpeaks('reading')} locale={locale} makeWay={makeWay} onTogether={() => openLine(pairLine())} row={tryHere()} />
          ) : null}
          {offeredShare && !standingAsAgent && memoryScope?.profileId === storageScope?.profileId && !mouthOpen && !turning ? (
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              <span className="jar-char-bubble-body">
                {offeredShare.text || offeredShare.pictures.length ? <>
                <span className="jar-char-bubble-of">{say('kindShared')}</span>
                <span className="jar-char-bubble-all">
                <span className="jar-char-bubble-reading"><BreathWords text={say(savedCount === 0 ? 'worldShareArrivedFirst' : 'worldShareArrived')} /></span>
                <SharedPictures pictures={offeredShare.pictures} locale={locale} />
                {offeredShare.preview ? <span className="jar-char-bubble-of waka-share-said">“{offeredShare.preview}”</span> : null}
                {offeredShare.site ? <span className="jar-char-bubble-of waka-share-site">{offeredShare.site}</span> : null}
                {offeredShare.trouble ? <span className="jar-char-bubble-of">{say(offeredShare.trouble)}</span> : null}
                {/* What they shared just now may be the one behind this: it is not lost. */}
                {shares.length > 1 ? <span className="jar-char-bubble-of" data-more>{say('worldShareMore')}</span> : null}
                </span>
                <BubbleActs>
                  {offeredShare.several ? <button type="button" className="jar-char-bubble-act" onClick={() => setToBring({ ...offeredShare.several!, share: offeredShare.share })}>{say('bringApart')}</button> : <>
                  {offeredShare.pictures.length || (!draft.trim() && !composerDraft.draft.media.length)
                    ? <button type="button" className="jar-char-bubble-act" onClick={saveOfferedShare}>{say('worldShareThatsAll')}</button> : null}
                  <button type="button" className="jar-char-bubble-act" onClick={takeOfferedShare}>{say('worldShareAddNote')}</button></>}
                  <button type="button" className="jar-char-bubble-act" onClick={() => doneWithShare(offeredShare.share)}>{say('worldShareNotThis')}</button>
                </BubbleActs>
                </> : <>
                {/* NOTHING OF IT COULD BE TAKEN: why, and the photo button. */}
                <span className="jar-char-bubble-reading"><BreathWords text={say(offeredShare.trouble ?? 'worldShareMissed')} /></span>
                <BubbleActs>
                  {/* A chat that is not taken: what is taken, where it is taken. */}
                  {offeredShare.trouble === 'bringOthers' || offeredShare.trouble === 'bringNothing'
                    ? <button type="button" className="jar-char-bubble-act" onClick={() => { doneWithShare(offeredShare.share); setMenuRound(was => ({ n: was.n + 1, startsAt: 'bring' })); }}>{say('settingsBringIn')}</button>
                    : <button type="button" className="jar-char-bubble-act" onClick={() => sharePickRef.current?.click()}>{say('worldAddPhoto')}</button>}
                  <button type="button" className="jar-char-bubble-act" onClick={() => doneWithShare(offeredShare.share)}>{say(offeredShare.trouble === 'bringOthers' || offeredShare.trouble === 'bringNothing' ? 'worldClose' : 'worldNotNow')}</button>
                </BubbleActs>
                <input ref={sharePickRef} type="file" accept={PHOTO_ACCEPT} multiple hidden onChange={event => {
                  const files = [...(event.currentTarget.files ?? [])];
                  if (files.length) { doneWithShare(offeredShare.share); screenshotIntoNewNote(files); }
                }} />
                </>}
              </span>
            </div>
          ) : null}
          {!(offeredShare && !standingAsAgent) && !mouthOpen && !turning && !sittingCard && companionLine ? (
            /* THE SAME WHITE AS THE TOP OF MIND. This bubble wore a lighter
               fill (`--aside`) to step back from the reading; founder,
               2026-10-15: "make all ... the speech bubbles be the same color
               ... as the top of mind ... don't do that." */
            <div className="jar-char-bubble" data-jar-chrome="1" data-jar-interactive="1">
              {saysBack?.words ? <SaidWhole words={saysBack.words} /> : null}
              <div className="jar-char-bubble-body">
                {/* THE SENTENCE IS THE DOOR — there is no longer a second
                    line under it offering to open one.

                    Founder: "no matter what the character is saying, clicking
                    on what it says should open up a chat." A "Talk about
                    this" beneath the words was already most of the way there
                    — it was deliberately not a pill, for the reason below —
                    but it still made a person read two lines to act on one,
                    and it put the verb somewhere other than the thing the
                    verb is about.

                    KEPT FROM THE OLD NOTE, because the reasoning survives
                    the control: "a pill inside a speech bubble is a dialog
                    box with an OK in it — the bubble stops reading as
                    something said and starts reading as something that wants
                    an answer." That is still why this is a line of speech
                    wearing a press, and not a button. */}
                {/* THE WEATHER GETS THE SAME NAMED ACT. Founder: "all
                    speech bubbles should have an action at the end." This
                    is the bubble that reports what has been happening, and
                    it led into a chat on a press nothing advertised. */}
                {/* An unreadable picture's words say nothing here either
                    (founder, 2026-11-12): only words read, or reading. */}
                {/* A picture's reaction, or the wait for it, outranks its raw
                    words: they show only when no line came (2026-11-28). */}
                {saysBack && visibleInspiration ? <SaidBack words={saysBack.words !== ''} first={savedCount === 1} attachments={visibleInspiration.attachments} came={visibleInspiration.came === true} quiet={stillDays} doing={keptMoment?.kind === 'looking' ? keptMoment.at : null} locale={locale} /> : keptLooking ? <>
                  {/* ═══ IT THINKS ABOUT WHAT YOU SAID; IT DOES NOT READ IT
                      BACK (founder, 2026-12-14: "instead of rereading what I
                      say maybe it should kind of process it and ask me
                      follow-up questions"). "Saved" stands at once, and while
                      the server writes its line back — a reaction, and a
                      question when one is worth asking — the creature says it
                      is thinking. The save's own words, or a picture's words,
                      were shown here before (journeys audit M3); a person's
                      own sentence handed back to them is an echo, not a
                      reply, so it is gone everywhere, not only for text. (On a
                      person's first three their words are lit over the bubble,
                      never in it: `SaidBack`.) When no line comes, "Saved" stands alone with its chat. */}
                  <span className="jar-char-bubble-reading waka-kept-doing">{keptLooking}</span>
                  {/* WHAT THE WAIT IS FOR, SAID (founder, 2026-12-28: "이 과정이 대체
                      뭘 위한 과정인지가 너무 뭐가 없어서 좀 별로"), in the one sentence.
                      THE THREE LIGHTS UNDER IT WENT (2026-12-30): WAKA is
                      chewing on it, for exactly as long as this stands. */}
                </> : settlesToSaved ? <>
                  <span className="jar-char-bubble-reading waka-kept-over">{savedWord}</span>
                </> : <>
                {savedUp && keptMoment && keptMoment.kind !== 'looking' && keptMoment.kind !== 'help' ? <BubbleOf open={!keptLink || stillDays || keptHelp ? undefined : keptLink.again ? { label: say('worldLineThen'), run: () => openLinked(keptLink.save.id) } : { label: say('worldLineTogether'), run: () => openLine(keptLine()) }}>{say(keptMoment.kind === 'ask' ? 'kindQuestion' : keptMoment.kind === 'thought' ? 'kindFromSave' : keptMoment.why ? 'kindTwo' : 'kindBefore')}</BubbleOf> : null}
                <span className="jar-char-bubble-reading">{
                  /* A SAVE OPENS A CONVERSATION, IT DOES NOT END ONE. Founder
                     meeting, 2026-11-20: "after you save something it should
                     prompt the user to chat more about it, not save it, end."
                     So a save with words is answered with a question, and
                     the act under it is the chat about it. */
                  savedUp && keptReaction ? <span key={keptReaction} className="jar-char-bubble-reaction" lang={textLang(keptReaction)}><ComesIn text={keptReaction} theirs={visibleInspiration?.own} whole={saysHere} /></span> : savedUp ? savedWord : companionLine}</span></>}
                {savedUp && keptAsk ? <span className="jar-char-bubble-ask" lang={textLang(keptAsk.question)}>{keptAsk.question}</span> : null}
                {/* ═══ CHAT WHEN THERE IS SOMETHING, SAVE WHEN THERE IS NOT ══
                    Founder, of "Quiet lately — Let's talk about it":
                    "determine when it's appropriate to say 'lets chat about
                    it' vs 'save an inspiration' ... the latter is more
                    appropriate."

                    THE RULE: a line ABOUT something you kept — last week
                    still warm, memories nothing rests on yet, what the
                    weather noticed — is worth a conversation. A line about
                    there being little or NOTHING — empty, quiet, too young
                    to see a shape — has nothing on the other side of a chat;
                    what it is asking for is the next thing kept, so it
                    opens the notepad. On the agent's wall that second kind
                    offers nothing, because only the agent writes there. */}
                {/* AFTER A SAVE, THE CHAT IS ABOUT WHAT WAS SAVED — not about
                    the words "I'm inspired!". A keep with no words (a file and
                    nothing else) has nothing to talk about yet, so no act. */}
                {savedUp && keptAsk && visibleInspiration ? (
                  /* THE READINGS ARE THE FOOT ROW, one per line under the
                     same hairline, and the last line is the chat for an
                     answer that is none of them: it opens on this question. */
                  <BubbleActs className="jar-char-bubble-acts--ask" data-ask-picked={keptPick ?? undefined}>
                    {keptAsk.options.map((option, index) => keptPick === null || keptPick === index ? (
                      <button key={option} type="button" className="jar-char-bubble-act" data-reading={index}
                        aria-pressed={keptPick === index} disabled={keptPick !== null} onClick={() => pickReading(index)}>
                        {option}
                      </button>
                    ) : null)}
                    {keptPick === null ? <button type="button" className="jar-char-bubble-act" data-invites="chat" disabled={talking}
                      onClick={() => { const own = visibleInspiration.own.trim(), kept = keptSubject(visibleInspiration);
                        chatOn({ ask: keptAsk.question, quote: own, inspirationId: kept.id || undefined, selection:{locale,text:own,source:{kind:'inspiration',id:kept.id,reaction:true}} }); }}>
                      {say(talking ? 'worldTalkOpening' : 'worldAskSomethingElse')}
                    </button> : null}
                  </BubbleActs>
                ) : saveHelp ? <BubbleFoot row={{ helps: true, label: say('thereRow'), run: () => { setJustDone(saveHelp.now); viewNavigation.write({ ...EMPTY_VIEW, open: 'there' }); } }} />
                  : savedUp ? (
                  /* ═══ "SAVED" OFFERS NOTHING (founder, 2026-12-28, of this
                     bubble: "이걸로 대화하기는 너무 내가 추구하는거랑 왜 다른지 너도
                     알지?") ═══ A chat offered under a bare "Saved" hands the
                     person the job of finding what to talk about. A chat act
                     stands only under a thought WAKA has said, in the words of
                     the move that thought opens (`next`, written in the
                     same call as the thought); one with no such
                     words of its own has the save to open and no act.
                     REPLACES 2026-11-20 "after you save something it should
                     prompt the user to chat more about it" and E4's "Chat
                     about this". */
                  stillDays ? null : keptFelt && tryHere() ? <BubbleFoot row={tryHere()!} /> : keptLink ? null
                    : keptReaction && keptAsks?.length && visibleInspiration && !offline ? (() => {
                      /* No other inspiration to go and see: the chat, where WAKA goes on from it (it sent their next
                         question as theirs, which they had never seen), or, where the thought asks, the answer to that. */
                      const own = visibleInspiration.own.trim(), id = visibleInspiration.id, asks = asksOrOffers(keptReaction);
                      const begun = chatOnSubject(storageScope?.profileId, id);
                      if (begun) return <BubbleFoot row={{ at: 'talk', label: say('worldKeepTalking'), run: () => goOn(begun).run() }} />;
                      return <BubbleFoot row={{ at: 'talk', chat: true, disabled: talking, label: say(asks ? 'worldLineAnswer' : 'worldLineMore'), run: () => { chatOn({ ask: keptReaction, turn: true, quote: own, inspirationId: id, asks: keptAsks, ...(asks ? {} : { say: null }),
                        selection: { locale, text: own, source: { kind: 'inspiration', id, reaction: true } } }); } }} />;
                    })() : null
                ) : null}
              </div>
            </div>
          ) : null}
          </UnderWaka>
          {/* WHAT CAN BE DONE ABOUT WHAT IT SAYS, IN ONE PLACE AND NEVER IN THE BUBBLE (2026-12-30; `UnderWaka`):
              what they can feel about it, held out by WAKA in a curve, and where it asks, the answer. */}
          <div className="waka-under" data-jar-chrome="1" data-jar-interactive="1">
            <div ref={setUnderWaka} className="waka-under-acts" />
            {(typedWay || saysHere && !hereAlone && (savedUp || !turning && !mouthOpen && !reviewing)) && atNowView && !backgroundHidden && homeChromeShown ? <>
              {saysHere && bubbleFree ? <p className="waka-feel-says">{say('stillHere')}</p> : null}
              {saveHelp ? null : <span className="waka-here-way"><button type="button" className="jar-char-bubble-act" onClick={() => { if (typedWay) setJustDone(typedHelp === 'now'); toSomebody(); }}>{say('thereRow')}</button></span>}
            </> : null}
            {/* Held out for one thought at a time; between two of them they go back into WAKA. Where home says only that it is
                here there is no thought to go back from: they stood under that for 0.3 s, and moved the button (2026-12-31). */}
            {stillDays || typedWay ? null : <FeelFaces of={feltHeld?.body ?? null} to={answers} going={dissolving} felt={feltNow?.kind ?? null} feltTo={feltNow?.to} unheard={unheard} locale={locale} onFeel={giveFeeling} />}
            {feltHeld ? <FeltSays key={feltHeld.body} text={feltSays && feltSays.body === feltHeld.body ? say(feltSays.key) : null} stays={feltSays?.key === 'feelFailed'} going={dissolving} locale={locale} /> : null}
          </div>
          <div ref={measured.charSay} className="jar-char-say" data-jar-chrome="1" data-jar-interactive="1">
            {/* WHAT IT THINKS ABOUT YOU, ASKED WHERE YOU ALREADY ARE. The
                claims page is gone: this is the one thing the product needs
                from a person and cannot do alone, so it is asked by the thing
                that did the reading, on the screen everyone starts on. One at
                a time — a list of claims under the face would be the dense
                version of the thing "one line at a time" removed. */}
            {/* WHICH FORM IT IS WEARING, AND HOW TO CHANGE IT.
                The switch belongs here and not in a corner: the creature IS
                the identity, and the canvas already renders the agent as the
                same companion in a machine form, dissolving between the two
                with the aura held constant to say so. A corner toggle framed
                that as travel between two places. This frames it as what it
                is — one companion, two faces.
                A WORD, NOT A MYSTERY. Pressing a creature is not a
                discoverable gesture, so the form is named underneath it and
                the name is the control. It says where you are and changes it
                in one press. */}
            {/* WHICH FORM IT IS WEARING, AND HOW TO CHANGE IT.
                Founder: "instead of my agent being on the left, it should
                show up when I click on the right button, and it should be
                easily changeable between me and my agent at this part of the
                experience."
                Both sides, in the order the words go: you on the left, your
                agent on the right. A single label that toggled said where you
                were and hid where else you could be — which is the same
                mistake the wall dropdown made, with one option instead of a
                list. Two words, one inked, and switching is a press on the
                other.
                It belongs here rather than in a corner because the creature
                IS the identity: the canvas already dissolves between the two
                forms and holds the aura constant to say it is the same
                companion throughout. */}
            {/* THE FORM SWITCH MOVED TO THE TOP-LEFT CORNER. Founder:
                "switch between me and my agent should go in top left now that
                we have new entry point for chat." The corner was the chat
                door until the dock took that job, and whose material you are
                looking at is a better use of a fixed corner than a second
                entrance to a room the dock already names. */}
            {/* ═══ THE CLAIM IS A CARD YOU MOVE ════════════════════════════
                Founder, 2026-10-15: "I want this to be feeling like a swipe
                experience ... drag on laptop, swipe on mobile, to give this
                sense of a very easy yes or no." It was swiped up and down
                first; it is a `ClaimSlip` now, thrown sideways like the
                agent's pick ("better than the drag upward, drag down").

                WHAT STOOD HERE. Three words under the sentence — yes, partly,
                not true — and the two soft ones opened a conversation. The
                history of that row is in git (`ClaimCard.tsx`, then `ClaimSlip.tsx`); what
                carries over is everything that was load-bearing: the verdict
                still files the instant an answer commits, one card at a time,
                the queue advances without a round trip, and the sitting still
                ends on the top of mind coming back.

                PARTLY LEFT WITH THE ROW. Its job — an invitation to say what
                is true instead — is "Chat about it", the slip's third way out
                (pulled down, or the middle label), and the one link on the
                receipt after a "Not anymore", below. A no never opens the
                chat on its own: no has to cost what yes costs, or the gesture
                is a trap on one side.

                NO "IS THIS TRUE OF YOU?" ABOVE IT, still. Founder: "'is this
                true of you' kind of is too much like information." The labels
                under the slip say it instead, and they are the controls for
                anyone who does not drag. */}
            {/* ═══ WHY NOT — after a candidate was swiped away ═══════════ */}
            {reviewing && !mouthOpen && harvestWhy ? (
              <HarvestReasons
                key={harvestWhy.candidate.id}
                id={harvestWhy.candidate.id}
                text={harvestWhy.candidate.text}
                scope={storageScope}
                locale={locale}
                busy={harvestWhy.busy}
                failed={harvestWhy.failed}
                onReason={(reason, note) => letCandidateGo(harvestWhy.candidate, reason, note)}
                onKeepFixed={async (words) => {
                  const candidate = harvestWhy.candidate, since = sinceNow(), at = Date.now();
                  setHarvestWhy({ candidate, busy: true, failed: false }); setPicksGoing(n => n + 1); whyGoes(candidate.id, true);
                  const kept = await keepCandidate(candidate, words, false); setPicksGoing(n => n - 1); whyGoes(candidate.id, false);
                  /* Not kept: it stays open with the corrected words and says so — the swipe already declined it,
                     so putting the original back in the queue would only lose the edit. */
                  if (kept) { whyAnswered(candidate.id); pickKept(kept, since, at); } else whyNotHad(candidate.id);
                  return kept !== null;
                }}
              />
            ) : null}
            {/* ═══ AND THE SEAT DOES NOT SIT THERE EMPTY ═══════════════════
                Founder, on a bordered box with nothing inside it: "there
                isn't anything the user needs to engage with, so why is this
                box here?"

                THE SEAT HAD TWO CONTENTS AND ONE WAS JUST REMOVED. Its own
                note called it "one seat, two contents" — a claim that needs
                answering, or the reading's verbs — "never both, never
                neither". Taking the verbs out made "neither" reachable for
                the first time, and the branch went on rendering its frame
                around nothing. A box with no contents is the clearest
                possible case of chrome saying "something belongs here" when
                nothing does.

                SO THE READING BRANCH IS GONE, NOT EMPTIED. The claim branch
                above is untouched and is still the whole of it: when WAKA
                has something for you to answer, the seat appears with the
                question in it, and when it does not, there is no seat. That
                is what the founder checked — "just because I deleted the
                other thing doesn't mean this entire bottom experience is
                gone, right?" It is not: answering claims is a different
                branch of this same ternary and nothing in this change
                touches it. */}
            {!mouthOpen ? <AuthoredSaveNotice save={inspirationSave} locale={locale} /> : null}
            {/* ONE THING FROM ONE MOUTH. The narration ("you kept two memories
                today") stacked under the claim, so the creature was reporting
                the weather and asking you a question in the same breath — a
                third block of words in a column that already had two. The
                codebase's own whisper rule is one clause at a time; this is
                that rule holding across the two things that can speak, not
                just within each. The line comes back the moment the claim is
                answered. */}
            {/* WHAT IT SAYS NOW LIVES ABOVE ITS HEAD — see `.jar-char-bubble`.
                It was a line under the chin, which put it in the same column
                as the claim and meant one had to silence the other. Speech
                and a question are different acts and now have different
                places: the creature talks upward, and what it is asking you
                stays beneath it. */}
            {/* WHAT THE RECEIPT OFFERS IS THE CONVERSATION, not a second door to
                a note. "Reflect" opened a private note on the thing just kept
                — and the thing just kept already carries that door, on its own
                card, where a note about a thing belongs. This is the move the
                moment is actually for.
                It is offered only when there are words to talk about: a keep
                that is a file and nothing else has not said anything yet. */}
            {/* THE RECEIPT UNDER THE BOX IS GONE. Founder, 2026-10-16: "remove
                the saved and lets chat about it at the bottom" — the creature
                says it now ("I'm inspired!", with the chat as its act). */}
          </div>
        </div>
        {mouthOpen ? <InspirationComposer noticeInDock key={memoryProfileId} owner={conversationProfile && conversationProfile.type !== 'human' ? formatMessage(locale, "worldSavingToProfile", { name: conversationProfile.name }) : undefined} text={draft} media={inputMedia}
          linkText={composerDraft.draft.linkText ?? ''} onLinkText={composerDraft.setLinkText}
          recordingCandidate={composerDraft.draft.recordingCandidate}
          onChooseRecording={useNew => { composerDraft.chooseRecording(useNew); setMouthNote(''); void composerDraft.flush().catch(reason => sayMouthProblem(draftProblem(reason))); }}
          locale={locale} ready={composerDraft.ready} busy={preparingInspiration || checkingFiles}
          uploadingId={uploadingMediaId} error={mouthNote || (composerDraft.error ? say(composerDraft.error) : '')}
          placements={composerDraft.draft.placements} onPlacements={composerDraft.updatePlacements} draftKey={composerDraft.draft.id}
          restoreCaret={mouthCaretRef.current}
          onChatPasted={() => setChatPasted(true)}
          onTextFrom={update => {
            /* The draft's words as they are now (dictation may have added
               some since the press that asked for this). */
            const next = update(composerDraft.current.current.text);
            if (!next) return;
            mouthCaretRef.current = next.caret; draftRef.current = next.text; setDraft(next.text); setMouthNote('');
          }}
          save={inspirationSave} recording={recording} inputRef={mouthFieldRef}
          onText={(text, caret) => { if (text.length - draftRef.current.length > 60) setPastedBig(true); mouthCaretRef.current = caret; draftRef.current = text; setDraft(text); setMouthNote(''); }}
          onFiles={files => { void addInspirationFiles(files); }}
          /* A drop while a save is in flight is refused in words, on the
             note's own line, never taken and lost (founder, 2026-12-27). */
          onRefusedDrop={() => setMouthNote(say('worldDropWhileSaving'))}
          onRefusedPaste={() => setMouthNote(say('worldComposePasteRefused'))}
          onDropped={addArrivedFiles}
          onDocuments={files => { void addInspirationFiles(files, 'file'); }}
          noteBar={{ mic: noteBarMic, save: noteBarSave, state: noteBarState }}
          /* Cohort concept stays hidden from regular users on Home capture. */
          /* SEAM (design E3): what the server read off the large photo. The
             reading API is being built separately; until it lands nothing
             answers, so the quote is not drawn. Wire it here — keyed by the
             hero attachment's id — and `InspirationComposer` does the rest. */
          arrival={shareArrived}
          /* SPEECH HAS ITS OWN VIEW (founder, 2026-11-08): while dictation
             listens, the bar gives way to `ListeningView`; Done stops it and
             the words stand in the note as text. */
          listening={dictation.active ? { onDone: () => dictation.stop(), onSave: saveSpoken, dictation } : undefined}
          onRetryFile={id => { void retryDraftFile(id); }}
          onRemove={id => { if (id.startsWith('text-link:')) setDraft(removeInspirationLink(composerDraft.current.current.text, id.slice('text-link:'.length)));
            else composerDraft.setMedia(composerDraft.current.current.media.filter(item => item.id !== id)); }}
          draftUpdatedMs={composerDraft.draft.updatedAt}
          /* `onPast` IS GONE WITH THE CHEVRON IT FED. It carried a real
             lesson — leaving through history and writing an address in
             sequence raced, and the pop landed last — but the control it
             was wired to was removed by the founder ("I can just go to all
             the inspirations using the bottom panel") and nothing has
             called this since. The lesson lives where it still applies:
             `openOverHome` writes ONE destination, which is why pressing a
             place from inside the notepad does not need a close first. */
          discardDisabled={dictation.listening || dictation.transcribing}
          onDiscard={async () => {
            if (preparingInspirationRef.current || checkingFilesCount.current || inspirationSave.pending || inspirationSave.busy || recording.phase !== 'idle' || dictation.listening || dictation.transcribing) return false;
            const epoch = composerEpoch.current;
            preparingInspirationRef.current = true; setPreparingInspiration(true);
            try {
              if (!await composerDraft.discard() || composerEpoch.current !== epoch) return false;
              draftRef.current = ''; setMouthNote(''); setMouthOpen(false); viewNavigationRef.current.closeToHome();
              return true;
            } finally {
              if (composerEpoch.current === epoch) { preparingInspirationRef.current = false; setPreparingInspiration(false); }
            }
          }}
          asking={leaveAsking} onStay={() => setLeaveAsking(false)}
          onClose={() => saveAsDraft()} onSubmit={() => { void keepIt(); }}
          onBack={backPage} gesture={viewNavigation.href}
          onKeyDown={onMouthKey} onForkDraft={() => { void forkDraftAndClear({ fork: composerDraft.fork,
            clearConflict: () => setMouthNoteState(note => (note.conflict ? { text: '', conflict: false } : note)),
            sayProblem: sayMouthProblem }); }}
          draftConflict={composerDraft.error === 'worldDraftChangedElsewhere' || mouthNoteState.conflict} /> : null}
      </> : null}

      {/* SECTION S IS GONE. The sky — a whole viewport above headquarters
          holding every signal still forming, its sentences, its satellites and
          its verbs — is no longer shown to anyone (founder, 2026-08-25: "we
          decided to remove showing the signals to the end users, so remove the
          sky"). Signals are still derived, still stored, and still what the top
          of mind is written from; they are simply not a place you can stand in
          any more. The world is headquarters and the ground. */}

      <canvas ref={measured.canvas} className="jar-canvas" aria-hidden="true" />

      {/* THE EMULSION. Above the layout and the type, below the chrome that
          has to stay legible (the panel, the dial, the back link). It blends
          rather than covers, so it lifts the midtones and leaves the blacks
          black — which is the whole reason it cannot live inside the canvas,
          where its backdrop is transparent and `overlay` silently becomes a
          flat grey sheet. It is fixed to the FRAME, not to the layout: film
          grain belongs to the lens, and does not slide when you scroll. */}
      <div ref={measured.grain} className="jar-grain" aria-hidden="true" />

      {/* The reading panel: a focused orb's information, beside the orb. It
          fades in and out; it never slides, and it never owns the screen. */}
      {panel && panelBall ? (
        /* NO KEY, DELIBERATELY (founder, 2026-08-27: "card still blinks when
           moving from one to another"). Keyed by the memory's id, every move
           unmounted the card and mounted a fresh one — and `--in` is an
           ANIMATION, so a fresh mount replays the appearance however the
           open/close state is managed. That key WAS the blink: the state fix
           before this one was correct and could not have been sufficient.
           One element, contents turning like pages; what a new memory must
           reset — the scroll — is reset explicitly where `panel.id` changes. */
        <DialogSurface
          ref={panelRef}
          active={panelOpen}
          onClose={() => { simApiRef.current?.release(); setSelectedId(null); }}
          className={`jar-panel${panelOpen ? " jar-panel--in" : " jar-panel--out"}`}
          data-jar-chrome="1"
          role="dialog"
          aria-label={say("worldASavedInspiration")}
        >
          {/* THE HEAD IS ONE ROW (founder's sketch, 2026-08-25: "must be
              aligned centered"). The date and the visibility pair were two
              independently placed things that only LOOKED like a row — the
              date a block padded 56px left and 120px right to dodge controls
              that have since moved, the pair absolutely positioned at
              `top: 14px`. Two different boxes, two different vertical
              origins, so nothing lined up with anything and the gap changed
              with the length of the date. They are one grid now, centred
              against each other, and neither knows where the other ends. */}
          <div className="jar-panel-head">
          {/* THE WHISPER ATTRIBUTION IS GONE WITH ROOMS. A room orb's card
              headed with whose save it was — the author's name, and the date
              only where the evidence carried one, because leaving a fact out
              is honest and guessing at it is not. Every orb is yours now, so
              the date alone is the whole head. */}
          {(
            <span className="jar-panel-when jar-label">
              {/* the date alone, with its year — "Two days ago · Aug 24" said
                  one fact twice, and the relative half goes stale while the
                  card stays open (founder, 2026-08-27) */}
              {dateStamp(panelBall.capturedMs, locale)}
              {panelHasReflection ? <span className="jar-panel-reflected"> · {say("worldReflected")}</span> : null}
            </span>
          )}
          {/* ═══ `PRIVATE / PUBLIC` IS GONE FROM THIS CARD ═══════════════════
              Founder, 2026-10-12, asked directly: remove it, with rooms.

              WHAT STOOD HERE AND WORKED. A lit/dim pair at the top right —
              the same shape the mouth wears while writing, both words always
              present, the standing one lit, pressing the other one moving it
              — with `aria-pressed` on each and Private as the state you got
              by touching nothing. It was the founder's own design (2026-08-25:
              "top right should have option to switch between Private ·
              Public. also call it private and public everywhere"), and
              un-publishing a memory a pattern stood on asked first, in the
              card's own foot, exactly as deleting does (2026-08-27: "similar
              warning should occur when changing what was public to private as
              well").

              WHY IT GOES WITH ROOMS RATHER THAN SEPARATELY. `public` on this
              column never meant the internet. `inspirations.visibility`'s own
              schema comment says it means THE ROOMS THIS PROFILE'S ACCOUNT
              BELONGS TO, and a room's ground was exactly that query: every
              current member's public captures. With rooms gone the control
              offered a choice between two states that are now identical, and
              its confirmation promised an audience that cannot exist — the
              sheet read "People in your rooms can read it and its
              attachments", about rooms there are none of. Shipping the room
              removal while leaving a control that says that would be the
              worst of both.

              IT WAS ALSO THE THIRD OF THREE. The settings panel's public
              group and the composer's frozen `onVisibility` switch went on
              2026-10-12 under "everything regarding public and private should
              also not be a thing in this new experience"; this one was left
              behind on the argument that its column means rooms rather than
              the internet, and filed as a question for the founder. They have
              now answered it.

              THE COLUMN IS NOT TOUCHED, AND THAT IS DELIBERATE — the same
              ruling made for `profiles.public_handle` on the same day, for
              the same reason. `inspirations.visibility` still stores what
              anybody already chose, `PATCH /inspirations/:id` still accepts
              it, and `lib/data`'s `Inspiration.isPublic` still carries it to
              this page. Closing the door is reversible; rewriting stored
              audience data is not, and nobody has asked for it. What IS now
              true and belongs in a report rather than in a comment: with the
              room routes gone, nothing in the product reads `visibility` to
              decide who may see a memory — the only remaining readers are the
              column itself and the flag this page no longer renders. */}
          <button type="button" className="jar-copy-link" onClick={() => void copyInspirationLink()}>{say('worldCopyInspirationLink')}</button>
          </div>
          {/* THE "MAKE THIS PUBLIC?" SHEET WENT WITH THE PAIR ABOVE. It was
              a warning and two words — keep private, make public — and the
              warning named rooms as the audience. */}
          {editing.open?.kind === "memory" && editing.open.id === panelId ? (
            /* THE SAME SLOT, THE SAME MEASURE, THE SAME FACE. It is the words
               you were just reading, with a caret in them — see
               `beginPanelEdit`. Nothing has moved and nothing is duplicated. */
            <textarea
              ref={(el) => {
                panelEditRef.current = el;
                if (!el) return;
                growPanelEdit(el);
                if (document.activeElement !== el) {
                  el.focus();
                  const at = panelCaretRef.current;
                  const to = at === null ? el.value.length : Math.min(at, el.value.length);
                  el.setSelectionRange(to, to);
                  panelCaretRef.current = null;
                }
              }}
              className="jar-panel-text jar-panel-edit"
              aria-label={say("worldWordsOfThisInspiration")}
              /* ONE, BECAUSE THE DEFAULT IS TWO. A textarea without `rows`
                 is rows="2", so `height: auto` in `growPanelEdit` never
                 measures below two lines — and a one-line memory grew a
                 phantom line the reading face doesn't have, which is the
                 height jump the founder recorded (view 164, edit 188, on
                 the word "save"). The law is "dont make height different
                 when viewing vs editing"; the honest way to equal heights
                 is measuring the same words the same way, not teaching the
                 reading face to hold invented air. */
              rows={1}
              /* why Save is dim on an emptied memory (the card cannot attach) */
              placeholder={(panel.detail?.attachments.length ?? 0) === 0 ? say("worldMemoryNeedsWords") : undefined}
              value={editing.open.text}
              onChange={(e) => {
                editing.retype(e.target.value);
                growPanelEdit(e.currentTarget);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  editing.leave();
                }
              }}
            />
          ) : (
            <p
              ref={panelTextRef}
              className={
                true
                  ? "jar-panel-text jar-panel-text--yours"
                  : "jar-panel-text"
              }
              style={markStyle}
              onClick={beginPanelEdit}
            >
              {markPassages(
                panel.detail ? panel.detail.text || panel.detail.preview : panel.keptText ?? panelBall.textPreview,
                panelMarks,
              )}
            </p>
          )}
          {/* STILL OPENING, OR IT DID NOT — and from the second, a way to ask
              again. The same states the archive's note page has. */}
          {panel.pending ? (
            <p className="jar-panel-note" role="status">{say("worldNoteOpening")}</p>
          ) : panel.partial ? (
            <p className="jar-panel-note">
              {say("worldCouldntLoadRest")}{" "}
              <button type="button" className="jar-panel-retry" onClick={retryPanelDetail}>
                {say("surfaceUnavailableRetry")}
              </button>
            </p>
          ) : null}
          {panel.detail?.attachments.length ? <InspirationAttachments items={panel.detail.attachments} locale={locale} /> : null}
          {/* THE CITED-BY SENTENCE WENT WITH THE ROOM THAT NEEDED IT. On a
              room's ground it said which of the room's readings had cited
              this save — attribution by reading, the finest grain a room was
              allowed to know about somebody else's memory. `citedWords` in
              `lib/words.ts` is gone with it; your own wall says what rests on
              a memory through the field's light and the provenance room. */}

          {/* Public capture cards are not signal statements. Room pattern
              reactions live in Shape together and never post a capture ID. */}

          {/* The one action. Everything else that used to be here — the
              sparks block, what this feeds, nearby in your jar — was
              apparatus: it made a person ask what each list was instead of
              reading what they saved. */}

          {panel.detail?.conversationOrigin?<p className="jar-review-context">{say('worldChatUserOrigin')}</p>:null}
          {reflectOpen && !panel.detail ? <p role="status">{say('worldOpeningAttachment')}</p> : null}
          {/* WHAT YOU ALREADY WROTE ABOUT THIS SAVE, READ BACK.
              `ReflectionFlow` stood here — 297 lines that generated a
              follow-up question, took an answer, kept a draft on the device,
              recovered that draft when the device could not keep it, and
              offered go deeper, retry, delete and copy-link around it. The
              founder folded the whole flow: *"Typing happens in one place
              only: when you correct."*
              What could NOT be folded is the words. Answers written through
              that flow are evidence the readings are drawn from; a save that
              says "· Reflected" and then cannot show you what you reflected
              would be the product hiding the person's own writing. So this is
              the same material, read-only: the question it was asked under,
              the answer underneath. No textarea, no draft, no verbs.
              It wears `.jar-reflection-turn` and `.jar-reflect-q`, which are
              `ReflectionFlow`'s own classes for exactly these two lines —
              borrowed rather than invented so the type ladder stays one
              ladder. Skipped questions never counted as reflected and still
              do not appear. */}
          {reflectOpen && panel.detail ? (
            <div className="jar-reflection-flow">
              {(panel.detail.reflections ?? [])
                .filter((item) => !item.skipped && item.answer)
                .map((item) => (
                  <div key={item.id} className="jar-reflection-turn" data-reflection-id={item.id}>
                    <p className="jar-reflect-q">{item.question}</p>
                    <p>{item.answer}</p>
                  </div>
                ))}
              {/* ONE PRESS BACK TO THE MEMORY (Law 2). The old flow carried
                  its own finish; a read with no finish is a surface you enter
                  and cannot leave, which is the founder's most-repeated
                  complaint. */}
              <p className="jar-ask jar-ask--row">
                <button type="button" onClick={() => { setReflectOpen(false); viewNavigation.write({ ...observedRef.current, reflectionId: null }, { observed: true, replace: true }); }}>
                  {say('worldBack')}
                </button>
              </p>
            </div>
          ) : null}

          {/* FORGET IT — and the law it does not break.
              "Fading never deletes" is a rule about the MACHINE: nothing goes
              dark because a server decided it had stopped mattering. A person
              throwing away their own memory is the opposite act, and the
              canon makes layer 1 editable and deletable on purpose. Only your
              own: another member's is theirs, and a room orb is a statement
              that was shared rather than a memory that can be reached.
              It asks once, in place, because there is no undo behind it. */}
          {/* ONE ROW, THREE VERBS, IN THE MEMORY'S OWN VOICE (founder,
              2026-08-25: "the bottom should be Reflect • Edit • Delete").
              The nest — one act in the open, the rest behind "more" — put
              the housekeeping a press further away than anybody expected it
              to be. Three lowercase words in the panel's own grammar now,
              reflecting first because it is the act this panel exists for.
              Visibility is not on this row any more: where the memory may be
              seen is a state, and it reads at the top right beside the date,
              not among the verbs.

              A room orb keeps its own law: another member's save offers no
              verb here at all (the verdict row above is the answer), and
              your own save in a room reflects but is never edited or
              deleted from the room's wall. */}
          {/* WHILE THE WORDS ARE OPEN, THE ROW IS ABOUT THE WORDS. Same place,
              same face as the resting verbs — the row does not move and does
              not grow; what it offers changes, because what you are doing has.
              The picture lives here rather than beside `delete`: changing what
              a memory IS — its words and what it carries — is one job, and the
              server reads a picture at capture time, so it feeds the signals
              exactly as the text does. */}
          {editing.open?.kind === "memory" && editing.open.id === panelId ? (
            <p className="jar-ask jar-ask--after jar-panel-foot">
              <span className="jar-panel-foot-l">
              <label className="jar-attach">
                {attaching ? say("worldAddingAttachment") : say("worldAddAttachment")}
                {/* THE COPY THAT DISAGREED. This offered `image/*` while the
                    other three pickers in the product offered seven named
                    types — so a TIFF, a BMP or an SVG was selectable HERE and
                    refused with a sentence THERE, on the same product, for the
                    same act. `image/*` is also the browser's own guess at a
                    type, which is the one input the photo rule's first
                    sentence says not to trust, offered as a filter.

                    It now quotes `PHOTO_ACCEPT` like the rest, and `attachTo`
                    below sniffs the bytes — the chooser and the check finally
                    agree about what this path takes. */}
                <input
                  type="file"
                  accept={PHOTO_ACCEPT}
                  disabled={attaching}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const id = panelBall?.sigId ?? panelId;
                    if (f && id) void attachTo(id, f);
                    e.target.value = "";
                  }}
                />
              </label>
              </span>
              {/* THE MIDDLE BECOMES `save` WHILE YOU TYPE (founder,
                  2026-08-25: "when user edits sth, replace the center left
                  right arrow icon with save button").

                  This argued the other way until today: that the carets should
                  stay, because taking the way out of a screen away from
                  somebody mid-use is a mistake this codebase has fixed three
                  times in other corners. The founder's ruling is better and
                  the old argument does not survive it. Stepping to another
                  memory with an edit open was never a way OUT — it was the way
                  to leave unsaved words behind on a card you are no longer
                  looking at. Leaving is `leave it`, one cell to the right, and
                  closing the card is the other. Neither has moved.

                  So the centre says what this footer is for while it is open.
                  It is the same word the mouth uses for the same act, in the
                  same slot the carets had, so nothing shifts under the
                  pointer when the edit begins. */}
              <span className="jar-panel-foot-c">
                <button
                  type="button"
                  className="jar-panel-save"
                  onClick={editing.keep}
                  disabled={
                    editing.open.saving ||
                    editing.open.saved ||
                    /* the archive's rule, from the same helper: no words is
                       keepable only beside an attachment */
                    !wordsCanStand(editing.open.text, panel.detail?.attachments.length ?? 0)
                  }
                >
                  {/* three states in one word, in the slot the carets will
                      have back in a moment: what you may do, what is
                      happening, and what happened. */}
                  {editing.open.saved
                    ? say("worldSavedWord")
                    : editing.open.saving
                      ? say("worldSaving")
                      : say("worldSave")}
                </button>
              </span>
              <span className="jar-panel-foot-r">
                <button type="button" onClick={editing.leave}>
                  {say("worldCancelEdit")}
                </button>
              </span>
            </p>
          ) : null}
          {/* Not saved: the words are still in the field, and Save is the way to try again. */}
          {editing.open?.kind === "memory" && editing.open.id === panelId && editing.open.failed ? (
            <p className="jar-panel-warn" role="alert">{say("worldNotSaved")}</p>
          ) : null}
          {/* WHY THE PICTURE DID NOT GO ON, UNDER THE ROW THAT OFFERED IT.
              The commonest reason is now a refusal rather than a fault:
              `attachTo` sniffs the bytes, so choosing a file this product does
              not take ends here with the sniffer's own sentence instead of
              with nothing at all. A press that visibly does something —
              "add a picture" becomes "adding…" and then changes back — and
              then says nothing is the failure this product has fixed in five
              other corners under its own law.

              A SIBLING AND NOT A CELL IN THE FOOT, because the foot is a `<p>`
              with three spans in it and a paragraph cannot hold a paragraph;
              and `jar-panel-warn` because that is already the card's voice for
              a quiet fact about this memory (it dresses the delete and
              unpublish warnings two blocks down). No new class, no new colour.

              IT IS CARRIED WITH AN ID so that stepping to the next memory with
              a refusal on screen does not re-point the sentence at a card it
              was never about. */}
          {editing.open?.kind === "memory" && editing.open.id === panelId
            && attachTrouble?.id === (panelBall?.sigId ?? panelId) ? (
            <p className="jar-panel-warn" role="status">{attachTrouble.text}</p>
          ) : null}
          {/* THE FOOT OF THE CARD, IN THREE PARTS (founder's sketch,
              2026-08-25): what you can DO at the ends, and the way to read on
              in the middle. The two carets were at the top left, in the
              corner the date wants and beside the pair that says who may see
              this — three unrelated things in one corner. Stepping is
              movement, and movement belongs at the foot, centred, where it
              reads as "and then" rather than as another verb. */}
          {/* THE ASK STANDS WHERE THE VERB STOOD (founder, 2026-08-27: "dont
              do hover card on a hover card"). The warning used to be a small
              sheet floating over the card — a second surface answering a
              press that happened on this one. It is the card's own state
              now: while the question is open the foot's verbs step aside and
              the sentence takes their row, so nothing covers the words you
              are deciding about. */}
          {forget.step === "asking" && forget.id === panelId ? (
            <div className="jar-panel-askrow">
              <p className="jar-panel-warn">{say("worldDeleteWarn")}</p>
              <p className="jar-ask jar-ask--row">
                <button
                  type="button"
                  className="jar-where-on"
                  onClick={() => setForget({ id: null, step: "rest" })}
                >
                  {say("worldKeepIt")}
                </button>
                <span aria-hidden="true"> · </span>
                <button type="button" className="jar-where-off" onClick={forgetIt}>
                  {say("worldDeleteItAnyway")}
                </button>
              </p>
            </div>
          ) : null}
          {/* AND THE ASK BEFORE UN-PUBLISHING. It was armed only when the
              memory was public AND a pattern stood on it — the mirror of
              delete's rule, because a warning with nothing to warn about is
              friction wearing a safety costume. That rule is still live for
              DELETING, which is the branch above this one. */}
          {!reflectOpen &&
          !editing.open &&
          !(forget.step === "asking" && forget.id === panelId) ? (
            <p className={`jar-ask jar-ask--after jar-panel-foot${panelHasReflection ? " jar-panel-foot--reflected" : ""}`}>
              {/* THE VERB IS `READ`, AND ONLY WHEN THERE IS SOMETHING TO
                  READ (2026-10-10). This cell used to offer `Reflect` on a
                  save with no answers yet, which opened a generated question
                  and a textarea — the writing flow the founder folded: *"Typing
                  happens in one place only: when you correct."* So the
                  write half is gone and the read half stays, because words a
                  person already wrote do not stop being theirs when the door
                  they wrote them through closes. On a save with no answers
                  the cell is now empty, which is the honest state: there is
                  nothing here to open. */}
              <span className="jar-panel-foot-l">
              {panelHasReflection ? (
                <button type="button" className="jar-panel-reflection-link" onClick={openReflections}>
                  {say("worldReadReflection")}
                </button>
              ) : null}
              </span>
              <span className="jar-panel-foot-c">{panelStepCarets}</span>
              <span className="jar-panel-foot-r">
              {(
                <>
                  {/* DELETING ASKS ONLY WHEN THERE IS SOMETHING TO SAY
                      (founder, 2026-08-25: "delete it without warning if
                      inspiration is not powering a signal. if it does, then
                      show a new modal to explain the situation"). A memory
                      nothing was read from goes the moment you say so —
                      a warning with nothing to warn about is friction wearing
                      a safety costume. A memory a signal stands on opens the
                      ask below instead. */}
                  {panelId && deleting.has(panelId) ? (
                    say("worldDeleting")
                  ) : (
                    <>
                      {panelId && deleteFailed.has(panelId) ? (
                        /* PROSE, AND IT SAYS WHAT IS TRUE: the memory is still
                           here. Beside the verb rather than in a sheet, because
                           nothing happened and nothing needs deciding — pressing
                           delete again is the whole recovery, so the verb stays
                           beside it (it was replaced by this line, which left
                           the recovery it describes with nothing to press). */
                        <span className="jar-panel-warn" role="alert">
                          {say("worldDeleteFailed")}
                        </span>
                      ) : null}
                      {/* ONE PRESS FROM A THING YOU KEPT TO A CARD OF IT.
                          Only your own, and only when it has words: the card
                          is the words, and a picture alone has nothing for
                          it to say (the renderer refuses an empty card). */}
                      {storageScope && !offline && !standingAsAgent && panel.detail && panel.detail.text.trim() ? (
                        <button
                          type="button"
                          onClick={() => {
                            const detail = panel.detail!;
                            setThingShare(inspirationShareTarget(locale, { text: detail.text, capturedMs: panelBall.capturedMs, attachments: detail.attachments }));
                          }}
                        >
                          {say("worldShare")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          panelPowersSignal
                            ? setForget({ id: panelId, step: "asking" })
                            : forgetIt()
                        }
                      >
                        {say("worldDelete")}
                      </button>
                    </>
                  )}
                </>
              )}
              </span>
            </p>
          ) : null}
        </DialogSurface>
      ) : null}

      {/* ================= WHERE A STATEMENT CAME FROM =================
          It leads with the statement itself, because the question the room
          answers is "how did THIS get said" and the claim has to be present
          for the grounds under it to mean anything.

          Then two panes. LEFT: every memory this statement stands on, in the
          order it was read, each clamped to a few lines with the span that
          did the reading still at full ink and its surround dim — the same
          salience the rows always carried, now with an honest edge instead of
          a silent truncation. RIGHT: the one you pressed, whole, fetched as
          the memory itself rather than as the preview the evidence carries.

          NOTHING MOVES BEHIND IT. The old rows flew the camera down into the
          field, which cost you the place you were reading from to find out
          where it came from — ruled out by the founder outright. */}
      {prov !== null ? (
        <DialogSurface
          className="jar-prov-room"
          onClose={closeProv}
          data-jar-chrome="1"
          role="dialog"
          aria-label={say("worldWhereThisCameFrom")}
        >
          <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: closeProv }} title={say("worldWhereThisCameFrom")} />
          <p className="jar-prov-room-lead">{prov.lead}</p>
          <div className="jar-prov-room-panes">
            <div className="jar-prov-room-list">
              <p className="jar-prov-lead jar-label">{say("worldReadFrom")}</p>
              {prov.rows.map((e) => (
                <button
                  key={`${e.signalId}:${e.inspirationId}`}
                  type="button"
                  className={`jar-prov-row${
                    provPick === e.inspirationId ? " jar-prov-row--picked" : ""
                  }`}
                  aria-pressed={provPick === e.inspirationId}
                  onClick={() => {
                    if (provPick === e.inspirationId && provFull?.id === provPick && provFull.text === "") setProvRetry((n) => n + 1);
                    else setProvPick(e.inspirationId);
                  }}
                >
                  {/* THE SAVE, NEVER THE NOTE ABOUT IT (2026-12-27). Under each
                      save stood `reason`: what the reading pass wrote to
                      itself about why it read the save that way, in the
                      third person. For a picture with no words that note
                      was all the row held, so the person was shown the
                      machine's note as if it were their save. A wordless
                      save is named as a picture. REPLACES the "explainability
                      pointer" under a ground (Law 4). */}
                  <span className="jar-prov-text">{e.preview || e.quote ? salience(e) : say("cohortPhoto")}</span>
                </button>
              ))}
              <ReviewEvidence rows={(prov.reviewSignalIds??[]).flatMap(id=>reviewEvidenceBySignal.get(id)??[])} locale={locale}/>
            </div>
            {prov.rows.length>0?<div className="jar-prov-room-full">
              {provPick === null ? (
                /* NEVER PRE-SELECTS the first ground: which memory you are
                   reading is a thing you chose. Until you choose, the pane
                   stays empty. STRIPPED: the "Tap one to open" line.
                   Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */
                null
              ) : provFull === null || provFull.id !== provPick ? (
                <p className="jar-prov-room-idle">{say("worldFetchingIt")}</p>
              ) : provFull.text === "" ? (
                <p className="jar-prov-room-idle">{say("worldProvFetchFailed")}{" "}
                  <button type="button" className="jar-board-act" onClick={() => setProvRetry((n) => n + 1)}>{say("homeTryAgain")}</button>
                </p>
              ) : (
                <p className="jar-prov-room-text">{provFull.text}</p>
              )}
            </div>:null}
          </div>
        </DialogSurface>
      ) : null}

      {/* the one ask before a delete used to float here as its own sheet —
          a card over the card (founder, 2026-08-27). It lives on the card's
          own foot now, beside the ask before un-publishing. */}

      <div className="jar-topbar" data-jar-chrome="1">
        {/* THE WAY OUT, AND THERE HAS TO BE ONE.
            Making the layout home orphaned every other screen: profile,
            settings and the list surfaces became unreachable because nothing
            linked to them. That is not a design choice, it is a door that was
            bricked up by accident.

            Two exits, and they are different kinds of thing, so they do not
            share a shape. The archive is the SAME memories in another
            register — words, editable, searchable — and it goes away once the
            layout can do everything it can. Settings is the account: it leaves
            the layout entirely and always will. */}
        {/* THE WAY OUT IS NOT A PLACE TO PUT THINGS.
            This grew to four pills in a row — archive, settings, rooms, who is
            here — which is a toolbar, and a toolbar is the thing this layout
            was built to not have. They were collapsed to one. But the one was
            a TERNARY: on a room wall the exit was replaced by the room's
            members, and this is the only link to /profile in the entire layout.
            So on four of six walls there was no way to your account at all —
            no settings, no language, no sessions, no sign out — from a slot
            named `jar-exits`, under a comment calling it "the way out".

            The way out never changes, so it never moves. Where you are
            standing is a different fact and gets the line below, which the
            fixed chrome already keeps for exactly this and which holds in all
            three sections — a room's identity was otherwise readable only
            down in the field, where the legend draws it. */}
        <div className="jar-exits">
          {
            /* ONE WORD, AND IT GOES ONE PLACE.
               This opened a drawer of six unrelated things — find, rooms, add
               an agent, settings, hold still, archive — which is a toolbar
               folded up, not a toolbar removed. Each of those belongs
               somewhere the layout already has:

                 rooms / agents  →  the ENDS OF THE AXIS. They make columns;
                                    the axis is what columns live on. You find
                                    them by walking to the edge of the layout.
                 find            →  the FIELD. It is a verb about memories, so
                                    it sits with them and answers with "/".
                 hold still      →  SETTINGS. A persisted preference about how
                                    this renders is an account thing.
                 archive         →  SETTINGS, and temporary either way.

               What is left at the top of the screen is the way out. */
            /* A DOOR IS NAMED FOR WHAT IS BEHIND IT. This said "Waka" — the
               product's name, printed on the product, next to nothing it
               explained. A label in this position has one job: say where
               pressing it goes. */
            /* WHERE YOU ARE, TOP LEFT — and it is the way into this space's
               settings. It replaces a caption that read
               "OUR AGENTS · YUN, DEMO AND FOUR MORE": apparatus, unclickable
               (it inherited `pointer-events: none` from the bar), and it spent
               the widest line on screen listing people you can already see by
               their hues in the field.

               A name in this position answers "where am I" and "what can I do
               about it" with one word. Every space has one, so it never
               disappears the way the account link used to — and settings are
               PER SPACE, because renaming a room, taking someone out of it or
               closing it are all facts about the space you are standing in. */
            /* A SPLIT BUTTON: the name opens where you are, the caret opens
               where else you could be (founder, 2026-08-24). This is the one
               way into a wall's own panel now — the name over the poster
               stopped being a second door — and the right half answers the
               question that used to need a walk to the edge of the world:
               which other walls exist, and take me there. */
            /* NOT WHEN IT WOULD ONLY SAY "ME" (founder ruling). At home on
               your own wall this pill reads your own name back to you beside
               the menu button, which is noise — you have not gone anywhere.
               It still appears the moment where-you-are is a real question:
               standing in a room, on an agent's wall, or down in the field.
               Switching walls lives in the menu now, and the pill comes back
               with `wallPick` because the list of walls is its own child —
               choosing that row opens the pill already showing the list. */
            /* THE WALL PICKER MOVED TO THE TOP-LEFT CORNER.
               Founder: "the top left should be a drop-down modal that lets
               you switch between your things. So like Agent 1, me." That is
               exactly what this was — the name of the ground you are on and
               the list of the others — and it was living in a bar that holds
               nothing else now. It renders into `Menu`'s left corner now, so
               it sits in the same row as the view switcher and the cog:
               the whole navigation of the product in one row rather than two
               bars stacked on each other. See `groundPicker`. */
            null
          }

          {/* WHEN YOU ARE, BESIDE WHERE YOU ARE.
              Founder, 2026-08-25: "let's find a new home for timeline. doesn't
              need to stay at bottom."

              It was a word at the bottom edge with the count under it, which
              made time a FIFTH signpost on a screen whose whole grammar is
              four: up is what you believe, down is what you kept, left and
              right are whose mind. Time is not a direction you can walk — it
              is a lens on whichever wall you are already standing on. So it
              belongs with the sentence that says which wall that is, and the
              bottom edge goes back to holding one thing.

              AND IT IS THE READING, NOT A LABEL. It said `timeline`, a name
              for an instrument, and the instrument then had to stay lit to
              say you had wound back. This says `now`, or the day you are
              parked at — so the fact lives in a word that is always there and
              the rail can be genuinely absent until you reach for it. */}
          {/* NO "NOW" IN YOUR OWN CORNER (founder ruling). It is the dial's
              handle — where you are standing in your own history — and on the
              home screen it sat in the top left underneath the menu button,
              two controls in one corner. It is also the least useful one
              there: pressing a word to learn that today is today, on the one
              screen that is always today, while "Your days" is a page with
              every day on it.

              IT STAYS IN A ROOM, and it stays once you have wound away from
              now. A room's board is one chain and winding it is how its
              history is read at all — removing the handle there would strand
              the whole dial, which is what trying it proved: 24 of its own
              tests went red in one run. */}
          {/* ONLY ONCE YOU HAVE WOUND AWAY FROM NOW. Founder: "why does the
              agent one have now? I want to make it exactly the same as my
              other pages." The handle used to appear on every wall that was
              not your own, which bundled two unlike cases under one
              condition — and the case that justified it was A ROOM: a room's
              board was one chain, winding it was the only way its history
              could be read, and removing the handle there once turned 24 of
              the dial's own tests red. Rooms are gone (founder, 2026-10-12:
              "방 없애"), so that half of the condition goes with them and the
              honest one is left: the word appears when it is the way back. */}
          {dial && phase === "ready" && !dialAway && parkedAt !== null ? (
            <span className="jar-when-place">
            <button
              type="button"
              className={`jar-when jar-label${parkedAt === null ? "" : " jar-when--away"}`}
              aria-expanded={timeOpen}
              aria-label={say("worldWindBack")}
              onClick={() => {
                /* the press that follows the hover confirms it; the one after
                   that is the way out */
                if (timeHovered.current) {
                  timeHovered.current = false;
                  setTimeOpen(true);
                  return;
                }
                setTimeOpen((v) => !v);
              }}
              /* a mouse arriving on the word is a reach for the list; a
                 finger arriving is the start of the press, and the press
                 already has an answer */
              onPointerEnter={(e) => {
                if (e.pointerType !== "mouse") return;
                timeHovered.current = !timeOpen;
                setTimeOpen(true);
              }}
              onPointerLeave={() => {
                /* the list stays up, but the memory of HOW it went up does
                   not: a pointer that has left and come back is a new reach,
                   and the press after it is a fresh answer */
                timeHovered.current = false;
              }}
            >
              {parkedAt === null ? say("worldNow") : dateWords(parkedAt, dial.end, locale)}
            </button>
            </span>
          ) : null}
        </div>

        {/* AND THE WAY OUT MOVES RIGHT. Two permanent things at the top of the
            screen, on opposite sides, each answering a different question:
            left is WHERE YOU ARE, right is HOW YOU LEAVE. They stopped being
            the same slot the moment the room's name needed somewhere to live,
            and putting them at opposite ends means neither can ever hide the
            other — which is exactly the bug the ternary here used to cause. */}
        {/* The ≡ drawer that stood here is gone (founder ask, 2026-08-24).
            It was scaffolding and said so; its rows did not vanish — the
            flat screens and the loop's two doors now live in the account
            drop, the one sheet this bar already had. */}
        {/* THE GEAR IN THE TOP RIGHT IS THIS BUTTON NOW (founder ruling:
            "top right should be everything regarding settings"). The labelled
            pill that used to live here opened exactly the same panel, so
            keeping both would have been one door drawn twice — and the pair
            overlapped, because the gear is placed in the same corner. The
            panel itself, its agent settings and every verb inside are
            untouched; only the handle moved. */}

        {/* WHAT YOU ARE LOOKING AT, WHEN IT IS NOT YOURS. It lives in the
            fixed chrome rather than on a wall because it is a fact about the
            whole session — so it is there in the sky, at headquarters and down
            in the field, and it cannot be travelled away from. */}
        {offline ? (
          <p className="jar-offline jar-label">
            {say("worldOffline")}
          </p>
        ) : null}
      </div>

      {/* THE WAY UP IS GONE WITH THE PLACE IT LED TO. It sat on the top edge
          and said what was forming overhead; there is no overhead any more,
          and a door onto a room that has been removed is worse than no door.
          The signals it counted are still derived and still write the poster —
          they are simply not somewhere a person goes. */}

      {/* ═══ THE BAND OF NAMES UNDER A ROOM'S WALL IS GONE ════════════════
          Founder, 2026-10-12: "방 없애" — remove rooms.

          A radiogroup of the room's members: press a name and the ground
          below became that person's memories. Two rulings are worth keeping
          out of it, because both outlived the control and neither is written
          down anywhere else. It was mounted AT EVERY HEIGHT rather than
          gated on `inField` — it had been gated, which meant it was not
          mounted at the height you ARRIVE at, the one moment a person needs
          telling that this ground is one of several. And the SKY was exempt:
          up there you are reading patterns, and whose ground is under you is
          not the question. It also carried full arrow/Home/End roving focus,
          which is the standard this product holds radio groups to. */}


      {dial && phase === "ready" && timeOpen ? (
        <div
          ref={dialRef}
          className={`jar-dial${dialAway ? " jar-dial--away" : ""}`}
          data-jar-chrome="1"
        >
          {/* THE DATES, AND NOTHING TO DRAG (founder, 2026-08-30: "instead
              of this draggable line, when clicking on now, just show the
              major dates to make them clickable").

              What stood here was `.jar-dial-track`: a 44px-wide invisible
              strip running nearly half the height of the screen, mounted and
              live to every press whether or not the instrument was showing.
              It swallowed presses meant for the walls list behind it —
              measured at x 110..140, y 50..420, and it took two attempts to
              reach ADD NEW through it. That is the jar's mouth bug again,
              the same shape: a control with no ink and a full-height box.

              MOUNTED ONLY WHILE IT IS OPEN, which is the fix and not merely
              tidiness. A list that does not exist cannot be in front of
              anything, so there is no rest state left in which this can take
              a press that was meant for the world. */}
          <div className="jar-dial-list" role="group" aria-label={say('worldDialLabel')}>
            {/* THE WAY BACK IS THE FIRST ROW. The rail had none: returning to
                the present meant landing a drag within half a day of the top
                of a line you could not see. */}
            <button
              type="button"
              className={`jar-dial-stop jar-label${parkedAt === null ? " jar-dial-stop--here" : ""}`}
              aria-current={parkedAt === null}
              onClick={() => windTo(dial.end)}
            >
              <span className="jar-dial-stop-date">{say("worldNow")}</span>
            </button>
            {/* NO CAPTION UNDER A DATE ANY MORE. A room's stop carried one —
                "Jina joined · the board changed" — read out of its door
                ledger by `groupHistoryCaption`. Your own wall and your
                agent's never had one: a date is the whole of what they are
                offering. The ledger went with rooms. */}
            {dial.stops.map((stop) => {
              return <button
                key={stop.at}
                type="button"
                className={`jar-dial-stop jar-label${
                  parkedAt === stop.at ? " jar-dial-stop--here" : ""
                }`}
                aria-current={parkedAt === stop.at}
                onClick={() => windTo(stop.at)}
              >
                <span className="jar-dial-stop-date">{stop.label}</span>
              </button>;
            })}
          </div>
        </div>
      ) : null}

      {/* The skeleton speaks PROSE, so it never enters the label register:
          all-caps is for eyebrows and meta, and "POURING WAKA…" is what
          happens when a sentence is put through it. */}
      {/* NAMING AN AGENT. One field, because that is all a profile needs to
          exist — what it becomes is written by the agent itself, working. */}

      {/* ================= THE AXIS, ALONG THE BOTTOM EDGE =================
          You could travel sideways forever and never know how far the layout
          went or what was in it — you found out by walking. Losing your sense
          of direction is the first named failure of a moving camera, and it
          is the one this layout had.

          The bottom edge maps the HORIZONTAL axis, which is the only thing it
          should ever have mapped: one mark per wall, in axis order — agents
          out to the left, you at the origin, rooms to the right. Where you are
          is lit. Everything you could reach is visible without moving.

          It never re-lays-out. A new room appears at the right-hand end and
          every existing mark keeps its place, so the map you learned yesterday
          is still true today — the single most load-bearing property of the
          one knowledge surface this was modelled on.

          It is also the keyboard-and-pointer route to travel, which dragging
          alone never offered. */}
      {/* HOW MUCH IS DOWN THERE, AND THE WAY TO IT (founder, 2026-08-25:
          "x inspirations saved should be at the bottom with a carrot").
          The ground is a whole section below and nothing on the resting page
          said it existed, let alone how much was in it. A count and a caret:
          the number is what you have, the caret is which way.

          THE NUMERAL IS DELIBERATE AND IT IS AN EXCEPTION. "States render,
          numerals never" holds everywhere it means something — an aliveness,
          a confidence, how many people agreed — because a number there invites
          a person to optimise a score. This is not that: it is the SIZE OF
          YOUR OWN ARCHIVE, the one quantity that is simply a fact about you
          and cannot be gamed by anybody but yourself. Asked for by name.

          It is not shown while you are already standing in the ground: a
          signpost pointing at the room you are in is furniture. */}
      {/* WHAT IS FORMING OVERHEAD — the way up, at the top edge, while you
          stand at headquarters (founder, 2026-08-25: "have a carrot and text
          to say philosophies and value to indicate sth will start forming up
          there"). Top of mind is current; philosophies and values are
          timeless, and the timeless half takes long enough to form that for
          now the place mostly says so. The door exists anyway, because a
          person can go and see that it is empty and why — a place is honest
          where a promise in a tooltip is not.

          ON EVERY WALL, NOT ONLY YOUR OWN (founder, 2026-08-27: "philosophies
          & value should be available on every page since every room will
          eventually have its own philosophies and values"). It was gated to
          your own column because yours was the only sky that could hold
          anything. That was a fact about how much had been built, and it had
          hardened into a rule about whose thinking has a timeless half — which
          is the opposite of what a room is for. The way up is a door to a
          place that says honestly what it holds, and that is as true standing
          in somebody else's room as in your own. */}
      {/* THE PRINCIPLES PILL THAT STOOD HERE IS GONE.
          It was a top-centre shortcut shown only on walls that were not your
          own, from when the self wall had its own chrome and the others had
          none. The view switcher covers every wall now and its middle row IS
          Principles, so this drew a second control in the same place saying
          the same word — founder, looking at an agent's wall: "why this
          screen so different? it should get the full changes."
          It was: the new chrome arrived on top of the old chrome, which had
          never been swept because it only ever appeared where the new chrome
          had not. */}
      {/* AND `origin/dev` 8b11c2f5 EXTENDED THIS PILL TO YOUR OWN WALL rather
          than removing it: it dropped the `atWall.kind!=="self"` gate and
          made the lit state read `principles?.length` on the self wall. That
          commit and this one are the same complaint answered from opposite
          ends — it made every wall match by giving the self wall the old
          chrome, and this branch made every wall match by giving every wall
          the dock. The dock wins here because the pill's destination is
          covered on EVERY wall by `PrinciplesOverlay` (dock row
          `worldDockPrinciples` -> `openOverHome('principles')`, rendered
          with `profileId={atWall.kind==='agent'?atWall.id:...}`), which also
          opens a Principle — and because two
          controls saying "Principles" in the same place is the exact defect
          the quote above is about. The sky itself is NOT orphaned: opening a
          principle from that overlay writes `section:'sky'`, and dev's
          other change in this region — the caret back down, now unlocked on
          the self wall too — is kept verbatim a few lines below, which is
          what gives that state its one-press way out. */}

      {/* AND WHAT THE SKY SAYS, STANDING IN IT. One sentence, in prose. The
          numeral law needs nothing here: what is forming is not countable
          yet, which is the whole point of the sentence. */}
      {/* Principle detail returns to its list; the list's Home action always
          exits to this profile, including after a direct link. */}
      {/* A PRINCIPLE, IN THE SKY: the shared header, "<" Back to Principles.
          The principle itself is the heading, so the title is empty. The
          sky has no page of its own in the DOM, so the row stands in a strip
          at the top of the screen. */}
      {phase === "ready" && inSky && !principlesOpen ? <div className="waka-surface-strip">
        <SurfaceHeader locale={locale} gesture={viewNavigation.href} srTitle={say('worldPrinciplesShortcut')}
          back={{ kind: 'back', onBack: backToPrinciples }} /></div> : null}

      {/* THE REACH. See its note above `reachable` — this is the ground made
          addressable without a pointer, and it is deliberately drawn nowhere.

          A listbox rather than a row of buttons, because that is what it is:
          one thing selected out of many, one tab stop for the whole ground,
          and the cursor named by `aria-activedescendant` rather than by moving
          real focus between two thousand elements.

          It sits beside the door in the DOM so the tab order reads the way the
          world does — the chrome, then the way in, then what is behind it. The
          two are never on screen together: the door is the way INTO the ground
          and this is the ground itself.

          WHAT A SIGHTED PERSON SEES when focus lands here is the orb lighting
          up, out in the field, because that is where the content is. There is
          nothing to outline: the element has no size and never did. */}
      {phase === "ready" && inField && reachable.length > 0 ? (
        <div
          className="sr-only jar-reach"
          role="listbox"
          tabIndex={0}
          aria-label={say("worldReachLabel")}
          aria-activedescendant={reachId ? `jar-reach-${reachId}` : undefined}
          onFocus={onReachFocus}
          onKeyDown={onReachKey}
        >
          {reachable.map((m) => (
            <div
              key={m.id}
              id={`jar-reach-${m.id}`}
              role="option"
              aria-selected={m.id === reachId}
            >
              {m.label}
            </div>
          ))}
        </div>
      ) : null}
      {phase === "ready" && inField && atWall.kind === "self" &&
        inspirations?.some((item) => item.reflectionCount > 0) ? (
          <div className="jar-reflection-key jar-label" data-jar-chrome="1">
            <span className="jar-reflection-key-dot" aria-hidden="true" />
            {say("worldReflected")}
          </div>
        ) : null}
      {/* the sky's sentence used to mount here, on arrival; it stands in each
          wall's own column now — see the block inside `.jar-wallcol` */}

      {/* AND THE WAY BACK UP, at the top edge, while you are in the ground
          (founder, 2026-08-25: "add carrot to go up at top of the screen when
          at ground"). The count and its caret point DOWN from headquarters and
          then get out of the way; this is the same promise aimed the other
          way, and it is the only thing on screen down here that says the world
          continues above you. Its opposite number never shows at the same
          time — one of the two is always the wrong direction. */}
      {phase === "ready" && inField ? (
        <button
          type="button"
          className="jar-up"
          data-jar-chrome="1"
          aria-label={say("worldBackUp")}
          onClick={() => simApiRef.current?.toTop()}
        >
          <span className="jar-caret jar-caret--up" aria-hidden="true" />
        </button>
      ) : null}

      {/* THE "N INSPIRATIONS" DOOR IS GONE FROM HERE TOO.
         Same stale pattern as the Principles pill and Find: a control that
         only ever rendered on walls that were not your own, from when the
         self wall had chrome and the others had none. Founder, on an agent's
         wall: "I want to make it exactly the same as my other pages, but this
         one still has the 10 inspiration bottom page and all of that."
         It is also a numeral printed on a screen, which the product's own law
         forbids — it survived the law for exactly as long as it was invisible
         to whoever wrote it. The archive is a destination in the switcher on
         every wall now. */}
      {/* `origin/dev` 8b11c2f5 EXTENDED THIS ONE TO THE SELF WALL TOO, on the
          same reasoning as the pill, and it loses to the same answer: the
          archive is `SavesOverlay`, reached from the dock on every wall, and
          the door's own text is a printed numeral — "states render, numerals
          never". The exception that justified the numeral was that it is the
          size of your own archive; the overlay says that in the place the
          archive actually is. dev's `.jar-saved--personal` CSS is therefore
          dropped from `home.css` rather than merged: there is no `.jar-saved`
          left for it to modify. */}

      {/* The mouth belongs below the companion, but a person can also be in
          the ground, the sky, or the room's past. From there the same act is
          one quiet shortcut back to now and into the existing composer. */}

      {/* THE STRIP OF WALL NAMES IS GONE (founder, 2026-08-25: "remove").
          It listed every wall along the bottom edge and lit the one you were
          on. I argued to keep it — on a first account its two marks were the
          only visible ways out — and the founder ruled twice, so it goes.

          WHAT KEEPS ITS PROMISE NOW, because a promise is not kept by a menu:
          up and down are on screen at all times, as `philosophies & values`
          at the top edge and the count of what you have kept at the bottom.
          Sideways is `.jar-way`, the neighbour's own name printed in the
          margin it lives past — which only exists when there IS a neighbour,
          and a first account has none to point at. So the case the strip was
          protecting is the case where sideways means nothing yet. The wall
          list under the name at the top left carries the rest, including the
          way to make another place. */}

      {/* WHICH KIND OF PLACE — asked once, with room to say what each is.
          A room and an agent are both a new column on the axis and they are
          nothing like each other: one is people, one is a machine that writes
          on its own wall. Two words in a strip could not carry that, so the
          choice is made here, where a sentence fits. */}
      {/* MAKING A PLACE WENT WITH THE LIST THAT OFFERED IT.
         The only door into this sheet was the last row of the wall dropdown,
         and that dropdown is a two-state switch now — me, my agent — because
         those are the two places the product currently holds. A sheet nothing
         can open is not a feature in reserve, it is a branch the next reader
         has to work out is unreachable. Rooms come back with their own door;
         git holds this until they do. */}

      {/* ---------------- THE REFLECTION, ON ITS OWN ----------------
          Founder, 2026-08-25: "have reflect workflow in modal."

          Reflecting from the CARD stays inside the card, because the memory
          is already open and the question belongs under its words. Reflecting
          from the MOUTH had no card, so it borrowed one — it selected the orb
          it had just made, which dragged the whole reading panel open to hold
          one question, with the memory's words, its verbs, its date and its
          visibility arranged around a textarea. You had just typed those
          words. You do not need them read back to you to answer a question
          about them.

          So it is its own sheet, in the shape this world already uses for a
          moment that owns the screen — the same one the seek line and the
          delete ask wear. It says what was kept, asks, takes the answer, and
          goes. */}
      {/* THE STANDALONE REFLECT SHEET IS GONE, AND IT WAS ALREADY
          UNREACHABLE BEFORE IT WAS DELETED (2026-10-10).
          It opened when a save was made with `reflect: true`, and the only
          thing that could ask for that was `InspirationComposer`, which calls
          `props.onSubmit(false)` and has done for as long as the control has
          existed — so `shouldReflect` was never true, `setReflectOn` was never
          called, and a `DialogSurface` with a generated question, a textarea
          and a "not now" way out sat in the tree being rendered by nothing.
          That is the exact shape of Law 8 in `docs/six-laws.md`: it
          type-checked, it read like live code, and it did nothing. It would
          have gone with the fold either way — the fold removes writing flows
          — but it is worth recording that the fold is not what killed it.
          `worldReflectOnKept` and `jar-reflect-room` went with it. */}
      {/* `ReviewPanel` STOOD HERE, AND SO DID THE WHOLE FOURTH PRODUCT
          (2026-10-10). Founder's workflow design counted the surface: 84 of
          the app's 847 user-facing strings belonged to Review — the largest
          single concept in the product, against three strings for the
          interaction meant to be at its centre — and ruled *"Collapse all
          five into 'correct a claim' — one text field, reached only after
          'not quite'."* That field has since gone too: correcting a claim
          is a conversation now, opened from the claim itself.
          What went with this one call: `ReviewPanel`, `ReviewDialogue`,
          `ReviewResult`, `ReflectionFlow`, `useReviewSession`,
          `useReviewDialogue`, `useReviewEntry`, the review draft and
          selection stores, the `/review/:id` route and its `?thought=`
          deep link, and the three `lib/api` resources behind them. Answers
          already written are still read: `ReviewEvidence` quotes them under
          the principles they are evidence for, which is where the collecting
          was pointed all along. */}
      <div className={`jar-personal-shortcuts${atWall.kind==='self'?' jar-personal-shortcuts--self':''}${atWall.kind==='self'&&inSky?' jar-personal-shortcuts--sky':''}${!inField&&!inSky&&wallCount>0&&(!atNow||(companionLine!==''&&!mouthOpen))?' jar-personal-shortcuts--above-count':''}`}
        hidden={!homeChromeShown}>
      {/* THE REVIEW SHORTCUT IS GONE FROM THIS CORNER. It was the one door
          into the folded flow, and `useReviewEntry` existed only to decide
          whether it should read "Review" or "Resume review" — a fetch on
          every arrival to label a button. Capture keeps the corner. */}
      {/* THE `--sky` MODIFIER IS `origin/dev` 8b11c2f5's, AND IT IS STILL
          NEEDED. That commit unlocked the caret back down on the self wall
          (`.jar-up--down.jar-up--personal`, which `home.css` parks at
          bottom:76px), so on your own wall in the sky there is now a control
          exactly where this row sits. 128px lifts the row clear of it. The
          rest of dev's version of this hunk — the review shortcut and its
          `reviewEntry.label` — is gone with the fold, and `useReviewEntry`
          with it, so dev's relabelling of that button had nothing left to
          relabel. */}
      {/* THE "CAPTURE INSPIRATION" PILL WENT (audit f2afcbe2, desk/78). It
          stood over the bar in the field, the sky and a wound-back wall,
          directly above the bar's own "Inspiration", which opens the same
          notepad: two controls for one act, one of them the loudest shape on
          the screen. The bar is the one place this act lives now. */}
      {/* AND SO IS FIND. Founder ruling, long since applied everywhere
          else: "find is just it should be a search bar on the your
          inspirations page instead." It survived here for the same reason the
          pill did — this corner of the product was only ever drawn on walls
          the ruling's author was not looking at. */}
      </div>
      {/* ONE DOOR ON THE LEFT, ONE ON THE RIGHT. `PersonalNavigation` used to
          sit along the bottom with Home, Inspirations, Principles and Find —
          four permanent controls on a page whose whole argument is that it
          holds three things. Every one of those verbs survives, as a row in
          the menu, so nothing was dropped to clear the screen. */}
      {/* THE CHROME IS NOT ONLY FOR YOUR OWN WALL ANY MORE.
          This was gated on standing at home because the left corner used to
          be a hamburger full of rows about your own material. The corner is
          the wall picker now — the control whose entire job is to say which
          ground you are on and take you to another — so gating it on being
          on your own ground made it unreachable from every wall it exists to
          get you out of. The switcher and the cog belong everywhere for the
          same reason they belong on the other pages. */}
      {/* ═══ THE DOCK ════════════════════════════════════════════════════
          Founder: "Do it like the mobile app where there are bottom buttons
          so that we can move across sections. Like, have a bottom navbar."

          THE FOUR RUNGS ACROSS THE TOP ARE GONE WITH IT. They named
          inspirations and claims, and both of those now live ON the home
          screen — so two of the four were doors to rooms you were already
          standing in. What is left is genuinely separate places, and places
          belong at the bottom where a thumb is.

          CAPTURE IS A DESTINATION HERE, NOT A SECOND DEMAND. Founder, on the
          screen with the note and the box on it at once: "there is a claim,
          there is save a thought, there's too many things that are happening
          at once here." The reference has no input on its home at all —
          capture there is a door you press. This is that door, and saving is
          still one gesture, which is the ruling that mattered.

          WORDS, NOT ICONS. The reference uses a five-icon bar; this product
          has one typeface and no icon set, and inventing one for the dock
          would be a second meaning channel arriving through the back. Four
          short words in the register this product already labels things in.

          (2026-10-18: the words stay, and the two that make a new one now
          carry a glyph IN FRONT of them. Founder: "add + icon in front of
          Inspiration, and chat icon in front of Chat." Drawn from the set
          the bar's tools already use, so it is not a second icon set.) */}
      {/* THE DOCK STANDS ON AN OPEN CHAT TOO. It was hidden there and shown
          on every other destination — including an open inspiration, which is
          the same depth of the same gesture — so reading one conversation was
          the single state in the product with no bottom bar. Founder, on the
          surface that made this rule: "this should be its own page, so bottom
          navigation always visible." A conversation is a page like the rest
          of them now, so it keeps the bar like the rest of them. */}
      {/* THE CREATURE'S QUESTIONS HAVE NO CORNER X (founder, 2026-11-29):
          the way out is "Later" under the answers, or the creature itself
          (`leaveReview`). The corners are hidden while it asks. */}
      {/* A PAGE WHOSE OWNER IS NOT KNOWN YET still has its way out: the
          lists, a chat and Principles draw their own header once their scope
          is here, and until then this one stands in, Close to home. */}
      {phase === 'ready' && standingIn ? <div className="waka-surface-strip">
        <SurfaceHeader locale={locale} back={{ kind: 'close', onBack: closePage }} /></div> : null}
      {/* "{n} INSPIRATIONS" LEFT THE NOTEPAD (founder, 2026-11-08: "i also dont
          like seeing 0 inspirations while im saving sth new"). Inspirations
          are reached from home by the handle over the bar, and from a new
          one by its "Past inspirations". */}
      {/* ═══ THE HOME BAR (design E1) ══════════════════════════════════════
          Write · Photo · Say it in one pill, Chat beside it — see
          `HomeBar`. It stands on home and nowhere else (nav system R7): every page
          leaves by its header's "<", and the notepad, a saved note and a
          chat write into the one `NoteBar`. */}
      {/* NOT OVER THE SHEET (founder, 2026-11-26: "hide buttons"): a sheet
          is its own surface, and the bar drawn on it cluttered its foot. */}
      {/* AND UNDER SAVE AND A CHAT, STEPPED BACK (founder, 2026-11-30: "the
          bottom bar should stay at the same exact placement"): the page's
          own bar stands on this line, so this one stays to fade its contents
          out where they are (and in again on Back), never reachable. */}
      {phase === 'ready' && (atNowView || (making && !viewNavigation.view?.open && !viewNavigation.view?.principleId)) && !reviewing && !savedNoteOpen && !viewNavigation.view?.sharePrinciple ? (
        /* NOT BESIDE THE SKY'S WAY BACK (design audit, 2026-12-07, Law 2):
           standing in the sky, its "<" back to Principles takes the bar's
           line, and on a phone the bar's row lay over it, so the way out
           could not be pressed. The bar steps away in place, as it does
           under a sheet. */
        <HomeBar locale={locale} away={backgroundHidden || settingsUp || picturing || (inSky && !principlesOpen)} dropping={dropOver && takesDrop}
          /* THE SAME PILL ON AN AGENT'S WALL, saving into the agent (nav
             system: the Kept list's "Keep a thought" was the web's one way
             to keep into an agent, and it went for this). Drawn only where
             you may write: your own wall, or an agent profile you own (the
             roster is your account's owned agents); a wall whose owner is
             not one of those gets no pill. The notepad then reads
             "Saving to {agent} · {date}". */
          save={!canWriteHere ? undefined : {
            onWrite: startNewInspiration,
            /* THE WORDS OPEN THE NOTEPAD (founder, 2026-12-27: "이거 커지기
               보다 그냥 노트 화면 열던게 나았던거 같음"). Nothing is typed in
               the bar; a picture and the microphone land in the notepad too,
               on a fresh page, as they always have. */
            onPhotos: screenshotIntoNewNote,
            onSay: sayIntoNewNote,
            /* The notepad's own mic is dim while its draft store cannot take
               words (`composerDraft.available`); Say it, which starts that mic,
               is dim for the same reason (code review, 2026-11-08). */
            canSay: composerDraft.available && (dictationAvailable() || Boolean(supportedRecordingType())),
            photoDisabled: !composerDraft.available,
            /* While the creature asks for photos, the bar's photo button is
               lit: it is the same door once the ask is answered. */
            photoLit: askToImport || asksForFirst,
          }}
          /* NO ROUND CHAT WITH NOTHING SAVED (founder, 2026-12-26: "Every
             single text and design component must earn its place"): there is
             nothing to chat about yet. Nor while the count is unknown, the
             rule the Saves circle keeps, so neither flashes in and out and
             the pill stands on the centre line in every state. Your own wall
             only; an agent's wall keeps both.
             UNLESS AN EARLIER CHAT STANDS: the circle is the one way from
             home back to it, so it is drawn with nothing saved too. Known
             without a request of home's own (`chat-stands`). */
          onChat={!standingAsAgent && (!inspirations || (inspirations.length + fieldBeyond === 0 && !earlierChat)) && cohort.seats.length === 0 ? undefined : () => openNewChat()}
          /* Fresh only: a bar mounted again later (back from Principles)
             does not replay an old answer. */
          beckon={beckonLit.n && Date.now() - beckonLit.at < 1700 && beckonLit.to !== 'star' ? { n: beckonLit.n, to: beckonLit.to } : undefined}
          /* The words as they stand on the device: the bar is drawn again after a page, and began empty. */
          answer={notQuite?.phase === 'asking' ? { about: notQuite.about ?? `line:${notQuite.entryId}`, text: readTyped(storageScope, notQuite.about ?? `line:${notQuite.entryId}`)?.text ?? notQuite.unsent ?? notQuite.typed, resumed: notQuite.typed !== undefined && !notQuite.pressed, onText: text => keepTyped(storageScope, notQuite.about ?? `line:${notQuite.entryId}`, { text }), placeholder: say('worldReadingCloser'), onSend: sendNotQuite, onCancel: () => { answerPutAway(notQuite.about ?? `line:${notQuite.entryId}`); setNotQuite(null); } }
            : hunchStep?.phase === 'asking' ? { about: guessKey(hunchStep.old), text: (hunch && readTyped(storageScope, guessKey(hunch.body))?.text) ?? hunchStep.unsent ?? hunchStep.typed, resumed: hunchStep.typed !== undefined && !hunchStep.pressed, onText: text => { if (hunch) keepTyped(storageScope, guessKey(hunch.body), { text }); }, placeholder: say('worldReadingCloser'), onSend: sendHunchCorrection, onCancel: () => { if (hunch) answerPutAway(guessKey(hunch.body)); setHunchStep(null); } }
            : undefined}
          /* STILL SIGNED IN GOES FIRST, whatever they pressed since: on a shared computer they would walk away from it. */
          notice={auth?.signOutFailed ? { text: say('profileSignOutError'), onDismiss: auth.signOutHeard }
            : notQuite?.unsent || hunchStep?.unsent ? { text: say('worldFixedNotSavedHere') /* the field stands open: nothing to press */ }
            : bringBack && !standingAsAgent ? { text: say(notGone?.asked.unsent === undefined ? 'worldAnswerKept' : 'worldFixedNotSaved'), onOpen: bringBack }
            : wordsBack && !notQuite && !hunchStep && !standingAsAgent ? { text: say(wordsBack.said), onOpen: wordsBack.open, onDismiss: () => { if (wordsAt === unsentWhy && unsentWhy) keepTyped(storageScope, unsentWhy, null); else if (wordsAt) wordsSeen(storageScope, wordsAt); } }
            : barSays ? { text: barSays.words, onDismiss: () => setBarSays(null) }
            : feltLeft && !standingAsAgent ? { text: say('feelFailedBehind'), onOpen: feltLeft.again, onDismiss: () => setFeltGone(null) }
            : importNotice ? { text: importNotice.map(key => say(key)).join(' '), onDismiss: importNotice[0] === IMPORT_ALL_IN ? undefined : () => setImportNotice(null) }
            : standingAsAgent ? undefined
            : importRun === 'bringing' && !importInBubble && !outbox.waiting ? { text: say('worldImportBringing'), waiting: saysWaiting ? 'light' as const : 'said' as const }
            : outbox.waiting ? { text: say(stillGone ? 'worldSaveWaits' : outbox.bringing ? 'worldImportBringing' : outbox.failed ? 'worldSendsItself' : 'worldChatSending'), waiting: overLine.current ? 'light' : 'said' } : undefined}
          /* ON AN AGENT'S WALL THE PULL OPENS ITS ARCHIVE. The sheet reads
             your own field, so it is yours alone; the agent's saves are its
             archive's, which leads with the same search. With the Actions
             menu gone this is the agent wall's one door to them. */
          /* NO HANDLE AT NONE (founder, 2026-11-10: "only make that
             inspirations caret clickable if at least 1 exists. dont show it
             if 0"), and none while the count is still unknown, so it never
             flashes in and out. Also opens for somebody in a program, whose
             lines stand beside their own. */
          pull={savesOpen ? undefined : standingAsAgent ? { onOpen: openSheet }
            : (!inspirations || inspirations.length + fieldBeyond === 0) && cohort.seats.length === 0 ? undefined : { onOpen: openSheet }}
        />
      ) : null}
      {/* THE DAY ONE ASK'S TWO PICKERS, mounted with the page rather than
          the bubble (see `importPhotosRef`). */}
      {storageScope ? <ImportPickers photos={importPhotosRef} files={importFilesRef} onPick={pickImports} /> : null}
      {toBring ? <BringNotes found={toBring} locale={locale} onSave={bringNotes} onBack={() => setToBring(null)} /> : null}
      {/* Every line the bubble says, said aloud as it changes; it stands for good. */}
      <BubbleHeard within={measured.mouth} here={phase === 'ready' && !backgroundHidden && !settingsUp && !picturing} />
      {picturing && phase === 'ready' && !backgroundHidden ? <HomePicture root={measured.root} sim={simApiRef} locale={locale} rows={inspirations ?? []} profile={memoryProfileId} onClose={() => setPicturing(false)} /> : null}
      {phase==='ready'?<Menu key={menuRound.n} startsAt={menuRound.startsAt} locale={locale} items={[]} current={menu.current} onSettings={setSettingsUp}
        /* Top-left entry point removed: all broadcasted list entry points live
           on the center character (thinking glasses) and Inspirations tabs. */
        /* NO ACTIONS MENU (2026-11-08). Founder: "i hate this. better
           position these 4 actions in current experience." Search is the
           field at the top of Inspirations; past chats are the chat page's
           own; principles are the bubble's "See all"; and
           review is asked by the creature, glasses on, when there is any. */
        /* THE CORNER IS CHAT, AND THE FORM SWITCH IS ON THE CREATURE.
           Founder: "I kind of want to give the feeling of, rather than my
           agent moving rooms, it kind of switches itself up to its agent
           form."
           That is the better model and the canvas already believed it: the
           change of form is a DISSOLVE, not a cut, and the aura is
           deliberately never pixelated because "its colour temperature is one
           of the two invariants that say this is still the same companion."
           The decision was already made in the drawing and contradicted by
           the navigation — a corner toggle says these are two PLACES, while
           the creature changing form says this is one companion with two
           faces, which is what one account with two profiles actually is.
           So the switch moved onto the creature, where the identity already
           lives, and the corner went to chat — which genuinely is a
           destination, because it has a list of past conversations behind
           it and nowhere else to be reached from. */
        /* CHAT HISTORY, BACK IN THE CORNER. Founder: "top left button should
           be chat history since moving between inspirations, top of mind,
           principles is done with the middle center dropdown." Conversations
           are a history rather than a depth of your own material, which is
           why they never sat among the three and why this corner is where
           they belong. */
        account={auth?.account ? { name: auth.profile?.name, email: auth.account.email } : null}
        settings={settingsCard ? { ...settingsCard, ...settingsDoors } : null}
        /* To the sign-in door; the session ends as home leaves (`signOutAsHomeLeaves`). */
        onSignOut={auth ? () => leaving.leave(() => { signOutAsHomeLeaves.current = true; navigate("/login", { replace: true }); }) : undefined}
        /* AND HIDDEN WHILE A SAVED NOTE IS OPEN, which `mouthOpen` already
           does for a new one. Founder: "it should go to the same exact UI
           as when I'm creating a new inspiration." A note is a page you are
           writing on; the two corners are the world's furniture and the
           notepad has never shown them. It also returns the 60px the
           archive reserves for them — see `.waka-page--note`. */
        hidden={!homeChromeShown}/>:null}
      {seek !== null ? (
        <InspirationSearch profileId={atWall.kind === 'agent' ? atWall.id : storageScope?.profileId ?? viewerIdRef.current ?? 'fixture'}
          /* the label said "find YOUR inspirations" on a room's wall, where
             the search still only ever reached your own archive and the
             surrounding ground was other people's. One wall kind, one
             meaning, no label. */
          query={seek} locale={locale}
          onQuery={setSeek} onClose={() => setSeek(null)} onPick={openSearchResult} />
      ) : null}
      {storageScope&&viewNavigation.view?.principleId&&viewNavigation.view.sharePrinciple?<PrincipleShare
        key={`${conversationScope?.accountId}:${conversationScope?.profileId}:${viewNavigation.view.principleId}`} scope={conversationScope ?? storageScope}
        id={viewNavigation.view.principleId} name={conversationProfile?.name??''} locale={locale} onClose={viewNavigation.closeShare}
        onChoose={id=>viewNavigation.write({...EMPTY_VIEW,wallId:viewNavigation.view?.wallId??null,principleId:id,sharePrinciple:true},{replace:true})}/>:null}
      {thingShare?.kind === 'pair' ? <PairShare saves={thingShare.saves} locale={locale} onClose={() => setThingShare(null)} />
        : thingShare?.kind === 'then' ? !overPast || stillDays ? null : <ThenNowShare past={{ ...past, check: () => { past.check(); if (storageScope) mayBeStill(storageScope.profileId); } }} of={thingShare.of} now={lead && lead.from !== 'nothing' ? lead.body : null} cards={pageSaves} locale={locale} onClose={() => setThingShare(null)} /> : thingShare ? (
        <ShareSheet target={thingShare} locale={locale} onClose={() => setThingShare(null)} />
      ) : null}

      {/* THE THREE THINGS YOU HOLD UP IN FRONT OF THE WORLD.
          Founder: "for your inspirations, after I click on it, I feel like
          I'm lost how to go back to the previous screen, and I didn't realise
          clicking on top of mind would leave me there. So maybe for your
          inspirations, this should just be a modal that you can escape to go
          back to your top of mind."

          ALL THREE, NOT JUST THE ONE THAT WAS COMPLAINED ABOUT. The archive
          was the surface the founder got lost on, but the principles and the
          conversations were the same machine with the same bug — reaching any
          of them unmounted the world, and once the world is gone there is
          nothing to return TO, only somewhere else to navigate. Fixing the
          one that was noticed would have left two that had not been noticed
          yet, which is how this product accumulated the problem in the first
          place.

          THEY NAME THEMSELVES, and they name WHOSE. The world behind is
          showing somebody's top of mind, and an unlabelled grid floating over
          an unrelated statement would be a second anonymous surface. The
          title follows the wall rather than the stored stance, so it cannot
          disagree with the world it is covering. */}
      {/* ═══ THE READING PAGE IS GONE, AND THE BUBBLE IS WHY ═══════════
          It was reached from exactly one place: pressing the top of mind in
          the creature's bubble, under "the user can click on it to go to a
          new page where the user can engage with it". That press opens a
          CONVERSATION now — founder: "even when user clicks on a top of
          mind, it should open up a chat" — which is that sentence answered
          better, because a chat is where engaging actually happens.

          So the page had no door left. A surface nobody can reach is not a
          feature in reserve, it is a thing that still compiles, still gets
          read by whoever opens this file, and still has to be kept working
          by everyone who changes the data under it. `?open=reading` goes
          out of `ViewOpen` with it, so an old link fails honestly rather
          than resolving to a blank world.

          WHAT WENT WITH IT: `ReadingPage`, its provenance list, and the
          copy that only it printed. `ReadingPanel` outlived it by a few
          weeks and is gone too, along with `AntechamberPanel` and
          `DuplicatesPanel` and their API clients — see
          `HowItWorksPanel.tsx`, which names all three. Nothing in this file
          reaches any of them; this paragraph is the pointer for anyone
          following an old reference here. */}
      {/* A PAGE THAT CANNOT OPEN STILL SAYS SO (2026-12-10, states render).
          Offline there is no profile to read, so Saves and Chat mounted
          nothing: the door opened onto sky and a lone Back. */}
      {offline&&!(conversationScope&&conversationProfile)&&(viewNavigation.view?.open==='saves'||viewNavigation.view?.open==='conversations'||viewNavigation.view?.conversationId)?
        <p className="jar-offline-page jar-label" role="status">{say("worldOfflinePage")}</p>:null}
      {conversationScope&&conversationProfile&&viewNavigation.view?.open==='saves'?<SavesOverlay
        canReview={conversationProfile.type==='human'} onRelevanceChanged={()=>verifyReadingRef.current(true)}
        onArchiveChanged={conversationScope.profileId === storageScope?.profileId ? erased => { if (erased) momentLost(erased); refreshPersonalArchive(); } : undefined}
        onNoteOpen={savedNoteChanged} onNoteEdited={id => { kept.changed(id); forgetCardLine(conversationScope, id); }}
        returned={arrivedBy === 'POP'}
        programs={conversationProfile.type === 'human' && storageScope && conversationScope.profileId === storageScope.profileId && (cohort.seats.length || viewNavigation.view.list) ? {
          seats: cohort.seats, asked: cohort.asked,
          list: viewNavigation.view.list,
          onAdded: (itemId) => {
            broadcastFeed.markSavedLocally(itemId);
            notifyBroadcastFeedChanged(storageScope.profileId);
            refreshPersonalArchive();
          },
        } : undefined}
        note={viewNavigation.view.note}
        onNoteAddress={noteAddressChanged}
        key={`${conversationScope.accountId}:${conversationScope.profileId}:saves`}
        viewState={listViews.inspirations}
        /* Your own name is not said on your own pages (audit, 2026-11-26:
           "look · Nov 26" read as a status); an agent's pages say whose. */
        scope={conversationScope} ownerName={conversationProfile.type === 'human' ? undefined : conversationProfile.name}
        locale={locale} profileId={conversationScope.profileId}
        title={say('worldMenuField')}
        onNewSave={conversationProfile.type === 'human' ? startNewInspiration : undefined}
        onCard={WAKA_CARD_OPEN && conversationProfile.type === 'human' ? () => navigate(WAKA_CARD_PATH) : undefined}
        onFilm={SEASON_FILM_OPEN && conversationProfile.type === 'human' ? () => navigate(SEASON_FILM_PATH) : undefined}
        /* The question under what WAKA says of an inspiration begins a chat on it. */
        onWaka={conversationProfile.type === 'human' && conversationScope.profileId === storageScope?.profileId ? {
          somebody: now => { setJustDone(now); viewNavigation.write({ ...EMPTY_VIEW, open: 'there' }); },
          notQuite: saysHere ? undefined : ({ id, line }) => { if (!offline) notQuiteOf('save', id, line)(); },
          ask: offline ? undefined : ({ id, text, sentence, asks }) => { chatOn({ ask: sentence, turn: true, quote: text, inspirationId: id, asks, ...(asksOrOffers(sentence) ? {} : { say: null }),
            selection: { locale, text, source: { kind: 'inspiration', id, reaction: true } } }); },
        } : undefined}
        /* THE SWITCH IS IN THE CORNER, AND IT ALWAYS WAS. Founder: "if the
           user changes it in the modal, then the page behind it should also
           change." Still exactly what happens — `ME / MY AGENT` in the
           top-left writes the address and every surface re-reads the owner
           from it. What this overlay no longer carries is a SECOND pair of
           buttons saying the same two words, which stood here while the
           corner's pair stood behind this sheet's own left edge, clipped to
           "MY AGE". The act survives; the duplicate does not. */
        /* ONE HANDLER FOR EVERY WAY OUT: Back on an open note (to the
           days), Close otherwise (home); Trash goes back to Settings. */
        onBack={backPage} gesture={viewNavigation.href}/>:null}
      {storageScope&&(principlesOpen||walkingHome)?<PrinciplesOverlay
        key={`${storageScope.accountId}:${atWall.kind==='agent'?atWall.id:storageScope.profileId}:principles`}
        locale={locale} profileId={atWall.kind==='agent'?atWall.id:storageScope.profileId}
        name={atWall.kind==='agent'?atWall.name:undefined}
        title={atWall.kind==='agent'?formatMessage(locale,'worldProfilePrinciples',{name:atWall.name}):say('worldPrinciplesShortcut')}
        whose={atWall.kind==='agent'?'agent':'own'}
        onNewSave={atWall.kind==='agent'?undefined:startNewInspiration}
        /* Always the plain act here (audit, 2026-11-26: "Continue draft" on
           Principles read like a bug); the notepad still opens on the draft. */
        newSaveLabel={say('worldDockSaves')}
        onAnswered={reloadPrinciples} askedFrom={row => pageFrom(askedLine(row))} afterYes={atWall.kind === 'agent' ? undefined : afterYes}
        onClose={closePage} gesture={principlesCrossing || openPrinciple ? null : viewNavigation.href}
        /* Its page is over this one: "<" there comes back here. */
        openId={pick} latest={principlesRead ? principleRows : null}
        onOpen={id=>{ lineArrives.current = true; viewNavigation.write({...EMPTY_VIEW,wallId:atWall.kind==='agent'?atWall.id:null,principleId:id}); }}
        onShare={atWall.kind === "agent" ? id => viewNavigation.write({...EMPTY_VIEW, wallId:atWall.id, principleId:id, sharePrinciple:true}) : undefined}
        crossing={principlesCrossing}
        /* Home, the world takes the creature back in the rest pose the walk
           ended on and lets its idle come back (`SimApi.settleIn`), rather
           than snapping it to mid-bob, dimmer and glowing in one frame. Only
           after a walk actually drawn home: a close with no walk has no
           walk's last frame to continue from. */
        onCrossed={(crossed, walked) => { if (walked && crossed && crossed === principlesCrossing && crossed.going === 'out') simApiRef.current?.settleIn(); setPrinciplesCrossing((current) => (current === crossed ? null : current)); }}/>:null}
      {lineAsked ? <LinePage key={besideLines.current.get(lineAsked)?.root ?? lineAsked} writes={writesLine.current === lineAsked} content={pageWaits ? null : linePage && offline ? { ...linePage, ask: undefined } : linePage} arrives={lineArrives.current} from={cameFrom.current} locale={locale} asking={talking}
        onOpen={id => { lineArrives.current = false; openGroundSave(id); }} gesture={viewNavigation.href} onBack={pDraft ? leavePDraft : backPage} /> : null}
      {storageScope && viewNavigation.view?.open === 'past' ? <PastThoughts key={storageScope.profileId} past={pageWaits ? { ...past, thoughts: [], days: [], more: false, state: 'reading' } : { ...past, check: () => { past.check(); if (storageScope) mayBeStill(storageScope.profileId); } }} now={lead && lead.from !== 'nothing' ? lead.body : null} cards={pageSaves} locale={locale} gesture={viewNavigation.href} feltAt={feltAt} onBack={backPage}
        onOpen={one => { openedEntry.current = null; openedLine.current = pastLine(one); lineArrives.current = true; cameFrom.current = null; viewNavigation.write({ ...EMPTY_VIEW, open: 'line', line: one.id }); }}
        onSave={id => openGroundSave(id)} onShare={stillDays ? undefined : one => setThingShare({ kind: 'then', of: one.id })} /> : null}
      {viewNavigation.view?.open === 'there' ? <SomebodyThere now={justDone} stays={thereStays} locale={locale} gesture={viewNavigation.href} onBack={backPage} /> : null}
      {openPrinciple && !principlesCrossing ? <LinePage key={openPrinciple.id} content={openPrinciple} arrives={lineArrives.current} locale={locale} asking={talking}
        onOpen={id => { lineArrives.current = false; openPrincipleSave(id); }} gesture={viewNavigation.href} onBack={leavePrinciple} /> : null}
      {/* Chats, their drafts, and their memory all belong to the profile in the address. */}
      {conversationScope&&conversationProfile&&viewNavigation.view?.open==='conversations'?<ConversationsOverlay
        key={`${conversationScope.accountId}:${conversationScope.profileId}:talks`}
        viewState={listViews.chats}
        locale={locale} profileId={conversationScope.profileId}
        title={say('worldPastChats')}
        onBack={backPage} gesture={viewNavigation.href}
        still={chatSwap.current}
        onGone={id => dropConversationDrafts(conversationScope, id)}
        onOpen={id=>{ chatSwap.current = true; chatOpener.current = null; openTalk(id); }}
        above={intro.people ? <PeopleList locale={locale} open={talkOpen} onTalk={setTalkOpen} /> : undefined}/>:null}
      {/* Closed, it is where they came from: home, or the chats. */}
      {talkOpen ? <PeopleTalk key={talkOpen} id={talkOpen} locale={locale} onClose={() => setTalkOpen(null)} onTalk={setTalkOpen} /> : null}

      {/* THE CONVERSATION ITSELF, ALSO OVER THE WORLD.
          Founder: "also dont move talk to waka in a new page. find better
          transition." And, of the page it used to be: "the most confusing
          chat experience ever with so many different buttons that I have no
          idea what its supposed to do."

          Both sentences were about the same screen and only one of them was
          about buttons. The controls were cut back to a transcript and a box;
          this is the other half. A conversation was the last surface in the
          product that still replaced the world, and it replaced it hardest —
          its own page, its own chrome, its own corners, its own idea of where
          you were standing. Every complaint about not being able to get back
          was loudest there for that reason.

          AND IT IS WHY THE ONE-PRESS RETURN CAN STOP BEING A CONTROL. That
          control existed to undo a navigation, it was built three times, and
          this morning it was a button that rendered, read "Your top of mind",
          and did nothing — because it found its destination by matching a
          string that had been renamed under it. An overlay cannot have that
          bug: leaving is dismissal, the world is still behind, and there is
          no destination to look up. The visible close below is the whole
          mechanism. */}
      {conversationScope&&conversationProfile&&viewNavigation.view?.conversationId?(()=>{
        const talkId=viewNavigation.view.conversationId==='new'?null:viewNavigation.view.conversationId;
        const owner=`${conversationScope.accountId}:${conversationScope.profileId}`;
        committedTalk.current=stillCommitted(committedTalk.current,owner,talkId);
        return <div className="waka-page">
          {/* A PAGE, NOT A DIALOG (`modal={false}`): its way out is its
              header's "<", and Escape calls the same handler. `way-out.test.ts`
              reads `data-way-out`. IT IS A `<section>` AND NOT A `<main>`:
              `ConversationPanel` renders its own `<main className="chat-page">`. */}
          <DialogSurface className="waka-over waka-over--talk" motion={chatSwap.current ? undefined : 'modal'} aria-label={say('worldConversationTitle')}
            data-way-out="talk"
            modal={false}
            focusFirst={false}
            escapeLeavesAsModal={false}
            onClose={backPage}>
            {/* NO HEADER, NO CORNER X (founder, 2026-11-30: "I don't like how
                the close of the chat is on the top left when most actions are
                usually in the center or towards the bottom"). The way out is
                "Back to now" in the chat's own bar; Escape and the platform's
                back call the same `backPage`. "Past chats" is the quiet word
                under the creature, and still goes home on its own "Back to
                now" (founder, 2026-11-12: "regardless how many times you do
                that the back button should always go back to home"). */}
            <ConversationPanel key={`${owner}:${talkId??`new${chatOpener.current?.id===null&&chatOpener.current.selection?.source?openerTurn:''}`}:${viewNavigation.view.principleId??''}`}
              scope={conversationScope} id={talkId}
              initialPrincipleId={!talkId&&viewNavigation.view.principleId?viewNavigation.view.principleId:undefined}
              initialConversation={committedTalk.current?.row} locale={locale}
              opener={chatOpener.current && chatOpener.current.id === talkId ? { ...(openerKept.current === chatOpener.current ? { kept: openerStands(chatOpener.current) } : {}), empty: chatOpener.current.empty, greets: greetsWith(chatOpener.current.greets), selection:chatOpener.current.selection,asks: chatOpener.current.asks, say: chatOpener.current.say ?? undefined, goesOn: chatOpener.current.say === null, ask: chatOpener.current.ask, quote: chatOpener.current.quote, turn: chatOpener.current.turn, inspirationId: chatOpener.current.inspirationId,
                /* Why?'s saves are read as the chat draws, not when Why? was pressed,
                   so one fetched from outside the loaded window still arrives (code
                   review, 2026-11-12). */
                sources: chatOpener.current.whyOf ? whyFor(chatOpener.current.whyOf) : chatOpener.current.sources } : undefined}
              onHistory={()=>{chatSwap.current=true;openOverHome('conversations');}}
              onClose={backPage} gesture={viewNavigation.href}
              /* A save under a reply opens at its own address, as the
                 "close to" card on home does; Back returns to the chat. */
              /* In the days after danger nothing of WAKA's is asked, in a chat on something from before as well. */
              asksNothing={saysHere || stillHeld}
              onKeptWords={made => { if (!memoryScope || atWall.kind !== 'self' || conversationScope.profileId !== memoryScope.profileId) return;
                const detail = toInspirationDetail(made); savedHere.current(); savesAnswered.current = new Set([made.id]); setOwedSaved(true);
                keptRef.current.put({ owner: `${memoryScope.accountId}:${memoryScope.profileId}`, id: made.id, text: detail.preview, own: made.text, attachments: detail.attachments }); setKeptSaves(n => n + 1); }}
              onOpenSave={id => { const nav = viewNavigationRef.current; carryToSave(id, () => nav.write({ ...(nav.view ?? EMPTY_VIEW), open: 'saves', note: id, compose: false, conversationId: null })); }}
              onAnother={(() => { const now = chatOpener.current; if (talkId || !now?.another || !now.ask || freshEntries().filter(row => row.body !== now.ask).length === 0) return undefined;
                return () => { passedOver.current.add(now.ask!); openNewChat(true); }; })()}
              /* WAKA's line put away (founder, 2026-12-29: "how to clear this convo").
                 Not passed over: the next new chat may bring it again. */
              onEmpty={talkId ? undefined : () => chatOn({ empty: true })}
              onPastChats={viewNavigation.view?.sharePrinciple || !hasOtherChats(talkId) ? undefined : () => { chatSwap.current = true; openOverHome('conversations'); }}
              /* The bar's middle group, lent for the mic and the ＋. */
              onCreated={row=>{if(row.profileId===conversationScope.profileId)committedTalk.current={owner,row};if(chatOpener.current&&chatOpener.current.id===null&&talkId===null)chatOpener.current={...chatOpener.current,id:row.id};}}
              /* `replace` on the new-to-id hop so dismissing does not land
                 back on the blank conversation you just started. */
              onChoose={next=>{if(next!==talkId)viewNavigation.write({...EMPTY_VIEW,wallId:viewNavigation.view?.wallId??null,conversationId:next??'new'},{replace:!talkId&&Boolean(next)});}}/>
          </DialogSurface>
        </div>;
      })():null}

      {/* ═══ THE ROOM, AND EVERY WAY INTO ONE, IS GONE ═══════════════════
          Founder, 2026-10-12: "방 없애" — remove rooms.

          THREE SURFACES STOOD HERE and they went together because they were
          one capability wearing three faces. `GroupPanel` — who is in the
          room, the whole-room stance row, propose / affirm / decline /
          counter, and the room-so-far history. The make-or-join sheet, which
          was already a tombstone here: nothing ever opened it, so the only
          way to reach it was to be in it. And the JOIN SHEET, which was the
          last live door — `?join=<code>` set `pendingJoin`, this rendered
          "Someone invited you", and one press put your name on a roll.

          WHY JOINING WENT TOO, which is the part that needs the argument.
          Joining worked. It was measured working on 2026-10-12 at 16:09 PDT
          against a signed-in account, and it survived the signed-out case as
          well — `RequireAuth` kept the query in `state.from`, so a stranger
          with a link signed up, onboarded, and landed on the sheet with the
          code intact. That was the whole problem. The audit established that
          `.jar-here-list`, deleted on 2026-10-09, had been at once the only
          list of your rooms AND the only opener of `SpaceSettings` — leave,
          rename, remove a member, close, copy the invite. Creating a room had
          gone before that. So the one door left was INWARD: a room you could
          be let into by a link somebody made before the cut, and then never
          leave, never invite into, never close. There is no point joining a
          room you cannot leave, so the door closed rather than the exits
          being rebuilt. The founder was shown both options and chose this.

          WHAT A REVIVAL WOULD COST, said plainly so nobody assumes it is a
          revert: the client for `/api/groups` is three types with no verbs,
          the nine route files behind them are gone, and the five tables they
          wrote are still in the database holding what people actually said in
          rooms. Rooms come back as a feature with exits, or not at all. */}

      {/* THE ACCOUNT, DROPPED. The mirror of the space settings on the left,
          and deliberately the same object: same panel, same flat register,
          anchored to the pill that opened it.

          What is IN it is only what belongs to the account rather than to a
          space — who you are signed in as, the way to the screen that can
          change it, and the way out. It does not reimplement the account
          screen: renaming a profile, language, sessions and deletion need
          focus traps and text that reflows at 200%, and that is what
          `/profile` is for. This is the door and the label on it. */}
      {/* THE ACCOUNT SHEET THAT STOOD HERE IS GONE.
          The gear opened it on this screen and navigated to /profile on every
          other one — the same corner meaning two different things depending
          on where you were standing, which is the exact objection the founder
          raised about the hamburger ("why is the hamburger menu changing
          depending on what screen I'm in?"). A corner cannot be the answer to
          "where is settings" while also being a different answer here.

          So the gear navigates, everywhere, and this sheet's contents were
          already at the place it navigates to: the name, the address, and
          signing out. The three panels it also opened — how it reads you, the
          antechamber, the gardener's question — went with it. They are
          diagnostics, not settings, and they were living behind a gear
          because a gear was the nearest unlocked door. */}
      {/* ═══ `SpaceSettings` IS GONE, AND IT COULD NEVER MOUNT ═══════════
          481 lines: a room's roll, its invite link, rename, leave, close,
          remove-a-member, and an agent's credentials. Its one JSX site stood
          here, gated on `settingsFor === spaceKey(atWall)` — and this is not
          a grep, it is a closed set: `settingsFor` initialised to `null` and
          had exactly three writers, all three writing `null`. `spaceKey()`
          returns `${kind}:${id}` and never the empty string, so that equality
          was false for the lifetime of the page. The opener was a per-row cog
          on the `.jar-here-list` wall picker, deleted on 2026-10-09 in the
          same commit that removed the only list of your rooms.

          SO DELETING IT TAKES NOTHING AWAY — it stops the code pretending six
          capabilities are there. What went with it from this file: the
          `settingsFor` state and its dismiss wiring, the agent-keys fetch
          effect and the forget-the-secret effect (neither could ever fire),
          `issueKey`, `revokeKey`, `agentKeys` / `minted` / `revoking` /
          `keysBusy`, `renaming`, `leaving` / `closing` / `removing`,
          `groupTrouble`, `leaveThisGroup`, `renameThisGroup`,
          `closeThisGroup`, `removeMember`, `copied` / `copyInvite`, and the
          `GroupVerb` / `GroupTrouble` types the panel declared. The agent-key
          half was already defanged two commits earlier — minting stopped on
          sight of the same proof — so what is lost there is a listing of
          credentials nothing creates any more.

          THE SERVER IS NOT TOUCHED HERE. `POST`, `GET` and `DELETE
          /agent-keys` all stand, and `lib/middleware.ts` still accepts those
          keys. If an agent becomes reachable from outside again, the listing
          comes back WITH the minting, on the same day, which is the lesson
          the audit actually taught. */}


      {/* "POURING WAKA…" AND "COULD NOT BE POURED — RELOAD" LIVED HERE, at
          z 7 under the loading screen's z 60: never seen, but read aloud by
          a screen reader beside the screen that is seen, so a failed load
          announced two different failures. The loading screen says it all
          now (see the `LoadingHome` call above). */}
    </div>
  );
}
