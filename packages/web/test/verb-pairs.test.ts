/**
 * EVERY VERB THE PRODUCT OFFERS HAS A WAY BACK, OR A REASON IT DOES NOT.
 *
 * goal: one-product-one-system, audit A6. Two findings in that audit were the
 * same defect wearing different nouns, and both were found by hand:
 *
 *   F3 — a principle's verbs ignored whose sentence it was, so you were
 *   offered `not mine` about your own words and a hard delete on the
 *   machine's.
 *
 *   F6 — rewriting a signal LOCKS its wording against regeneration, and the
 *   world offered the lock without the release. The board entry one surface
 *   away had both halves all along; the signal's was wired in the same
 *   session as the lock, without it.
 *
 * A third asymmetry turned out to be correct, and it is the reason this gate
 * is a REGISTER rather than a rule. `holdTopOfMindEntry` has no inverse on
 * purpose, stated where it is implemented: "there is no un-holding, by the
 * canon's design. You either keep a statement or you say it is not you; a
 * toggle back through 'held' would be a third state that means nothing." A
 * gate that mechanically demanded an inverse for every verb would have argued
 * that ruling into exactly the third state the canon refuses.
 *
 * SO THE PROPERTY IS NOT "every verb has an inverse". It is: every verb has
 * either a partner THE PRODUCT ACTUALLY WIRES, or a written ruling. Naming a
 * partner that exists in `lib/api` but is never called fails — which is
 * precisely the state F6 was in.
 *
 * WHAT COUNTS AS A VERB, mechanically: an exported function in `lib/api` that
 * reaches a write helper (`postJson`, `patchJson`, `putJson`, `requestVoid`,
 * `deleteJson`) and that something outside an import statement calls. Reads
 * are not verbs; an uncalled writer is not a verb the product offers.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source as text.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import ts from 'typescript';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../src");
const API = resolve(SRC, "lib/api");

const WRITERS = ["postJson", "patchJson", "putJson", "requestVoid", "deleteJson"];

function exportedWriters(text:string):string[]{
  const source=ts.createSourceFile('resource.ts',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  const functions=new Map(source.statements.filter(ts.isFunctionDeclaration).filter(node=>node.name&&node.body).map(node=>[node.name!.text,node]));
  const reachesWriter=(name:string,seen=new Set<string>()):boolean=>{
    if(seen.has(name))return false;seen.add(name);const definition=functions.get(name);if(!definition?.body)return false;
    let writes=false;
    const visit=(node:ts.Node)=>{if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)){
      const target=node.expression.text;if(WRITERS.includes(target)||functions.has(target)&&reachesWriter(target,new Set(seen)))writes=true;
    }if(!writes)ts.forEachChild(node,visit);};
    visit(definition.body);return writes;
  };
  return [...functions].filter(([name,node])=>node.modifiers?.some(modifier=>modifier.kind===ts.SyntaxKind.ExportKeyword)&&reachesWriter(name)).map(([name])=>name);
}

function everyFile(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    if (statSync(full).isDirectory()) everyFile(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/** The verbs the product actually offers, discovered rather than listed. */
function verbsOffered(): string[] {
  /* imports stripped: importing a verb is not offering it */
  let blob = "";
  for (const file of everyFile(SRC)) {
    blob += readFileSync(file, "utf8").replace(/import\s+[\s\S]*?from\s+["'][^"']+["'];/g, " ");
  }
  const found: string[] = [];
  for (const entry of readdirSync(API)) {
    if (!entry.endsWith(".ts") || entry === "http.ts" || entry.endsWith(".test.ts")) continue;
    const text = readFileSync(resolve(API, entry), "utf8");
    for (const name of exportedWriters(text)) {
      if ((blob.match(new RegExp(`(?<![\\w.])${name}\\b`, "g"))?.length ?? 0) <= 1) continue;
      found.push(name);
    }
  }
  return found.sort();
}

/**
 * A partner, or a ruling. A bare name means "this is the way back, and the
 * product wires it". `RULED:` means there is no way back and here is why.
 */
const REGISTER: Record<string, string> = {
  prepareConversationOpening: "RULED: a read-only POST resolves current owned source proofs without persisting anything; close discards its projection. First Send commits the descriptor with the conversation, whose deleteConversation exit erases it.",
  createProfileKey: "revokeProfileKey",
  leftPrinciple: "RULED: a no to a principle is acted on once they have left it; reactToLine with none, or another face, is the way back and puts it exactly where it stood",
  setIntroductionConsent: "RULED: the switch is its own way back; Turn on introductions is undone by Turn off introductions (in Settings, and End and turn off introductions in the chat), and turning off ends every open introduction, erasing its line and chat",
  sayIntroductionHello: "RULED: a hello on the light only visit reveals nothing; Not now withdraws it silently, and the other side cannot tell it from never having said hello",
  answerIntroduction: "RULED: Send approves the exact previewed line and completes only if the other side also sends; Not now before that closes this side only and tells the other side nothing. End undoes a completed introduction",
  endIntroduction: "RULED: ending is final for that pair; it erases the line and every message, so there is nothing to restore. Introductions themselves come back with Turn on introductions",
  dismissIntroduction: "RULED: only stops showing an introduction that already ended; nothing is deleted or shared by it",
  sendIntroductionMessage: "RULED: a chat message, like any sent message, is not unsent; ending the introduction deletes every message for both sides",
  putPrincipleInCohort: "takePrincipleOutOfCohort",
  takePrincipleOutOfCohort: "putPrincipleInCohort",
  placeInCohort: "RULED: the way back is taking a save out of the cohort (DELETE /api/inspirations/:id/groups/:groupId), which works with the flag off like leaving; its press is in the cohort place (`CohortPlace`, task E4 of `the-week-comes-home`)",
  fetchAnotherHunch: "RULED: not a choice the person makes: once the early guesses have each had their days, home asks once a day what else can be said (docs/generation.md); a guess it brings is answered like any other, with No or Not quite",
  reportAllRead: "RULED: not a choice the person makes: home says once a day that all of a reading was read (docs/generation.md, 'A new thought from old inspirations'), only while the server asks for it; what may come of it is another day's reading, which their own answers undo like any other",
  reportLineMet: "RULED: not a choice the person makes: it notes once that home's line was on screen or was opened (docs/what-lands.md), nothing shown depends on it, and it goes with the line or the account",
  writeMomentNote: "RULED: writing the note again is its own way back (one note a talk; each write replaces the words), and the note is never material, so nothing downstream needs undoing",
  markNoteLines: "RULED: a mark makes an ordinary save, and its way back is that save's own delete in the archive; the note's words are untouched by a mark, so there is nothing in the note to undo",
  takeOutOfCohort: "RULED: the way back is putting it in again (placeInCohort), from the save page's In the cohort toggle; taking out never deletes the save",
  leaveCohort: "RULED: the way back is joining again with the cohort's link, which asks for the notice and a yes afresh (ruling 3); nothing taken out on leaving is put back by itself",
  sayYesToPod: "sayNoToPod",
  sayNoToPod: "sayYesToPod",
  createCohort: "RULED: an organizer makes the cohort once for the week; there is no unmake in the console, because a cohort holds students' consents and saves, and those leave only by each student's own Leave or erasure (`the-week-comes-home`, G1)",
  setAdminJoinLink: "RULED: its own way back; Close the link is undone by Open the link, which brings back the same link, and neither touches anybody already in the program",
  createAdminCohort: "RULED: an admin makes a cohort once for a program; there is no unmake in the admin hub, because a cohort holds students' consents and saves, and those leave only by each student's own Leave or erasure",
  replaceCohortMoments: "RULED: the schedule is replaced whole, so its way back is saving it again as it was; a talk that holds saves cannot be removed (409), so no student's save loses its talk",
  proposePods: "RULED: proposals are only proposals; asking again replaces what still waits, and nothing is a pod until the organizer approves (ruling 2)",
  answerMeeting: "RULED: one press, private to the person who pressed it; pressing the other one changes it, and nobody else ever reads it, so there is nothing to take back (Phase 9)",
  replaceGroupings: "RULED: it saves the organizer's whole list of teams, buses and tours, so it is its own way back: add the name again, or rename it. Taking one out takes two presses, because the students who had picked it are asked again",
  saveMyGroupings: "RULED: it saves all that a student says they are in, so it is its own way back: the row on the program's page changes or takes back each answer, and leaving the program removes them",
  suggestMeetings: "RULED: a suggestion is only a name to meet; the other exit is each person's not now, and leaving the cohort removes every meeting with both answers (Phase 9)",
  answerPodStep: "RULED: the pod's one answer; pressing the other one changes it, and the step goes with any member who leaves (plan F5)",
  uploadTalkRecording: "takeDownTalkRecording",
  sendTalkTranscript: "takeDownTalkRecording",
  takeDownTalkRecording: "RULED: the speaker's words leave because somebody asked for that, so they are not held for an undo; the way back is sending the recording again, with the speaker's yes again",
  writePodSteps: "RULED: the organizer's; a pod that has a step keeps it, and it goes when any member leaves or erases their account (plan F5)",
  askWeekReading: "RULED: asked for by the student, only about themselves; a newer one replaces it on screen, and leaving the cohort or erasing the account removes every reading (plan F2)",
  answerTonightLine: "RULED: one answer per evening's line, the student's own; pressing another answer replaces it (plan F1)",
  answerWeekReading: "RULED: one answer per reading, the student's own; pressing another answer replaces it (plan F2)",
  decidePodProposal: "RULED: an approved pod's way back is each member's own: leaving the cohort leaves its pods, and erasing the account does the same; a rejected proposal is gone, and asking again proposes afresh",
  declineCohort: "RULED: pressing Not now on a cohort's notice adds one to a count that holds no person and no time, so there is nobody's press to take back; the way to join after all is the same link and a yes (`the-week-comes-home`, what has to be true, 2)",
  joinCohort: "RULED: the way back is leaving (POST /api/groups/:id/leave), which removes the seat, withdraws the consent and takes every save out of the cohort; erasing the account does the same. The phone surface's Leave is in the cohort place (`CohortPlace`, task E4 of `the-week-comes-home`)",
  answerSaveReaction: "RULED: one press keeps a reading WAKA offered as the save's reflection (founder, 2026-12-06); it is read as a nod, weaker than the person's words, so a chat correction or an edit of the save outranks it, and deleting the save takes it too. No unpick: the row says what was kept, and the question closes",
  markLinkOpened: "RULED: counts that the person opened the earlier save the moment after a save showed (founder, 2026-12-26), by outcome and with no id; nothing they wrote changes and nothing is stored about the save, so there is nothing to undo",
  markReactionSaid: "RULED: records that the creature said a save's reaction, so it is said once (founder, 2026-11-28); nothing the person wrote changes, and the reaction itself stays bound to its chat",
  markAskedSaid: "RULED: records that home said what answered an old question, so it is said once (2026-12-29); nothing the person wrote changes, and it goes with the question or the account",
  correctAsked: "RULED: what they say is closer about what answered an old question stands in its place (2026-12-29); the way back is the inspiration itself: changing its words or deleting it takes both",
  correctSaveReaction: "RULED: what they say is closer about WAKA's thought on one inspiration stands in its place (first-week audit, 2026-12-28); the way back is the inspiration itself: changing its words or deleting it takes both",
  answerHunch: "RULED: answers the creature's guess from the first saves; Yes is the same 'true' a person files on a signal (retracted on the signal's own card), and Not quite writes the person's words, which the next hunch honours and the next reading replaces",
  setPodMet: "RULED: its own way back: pressing again takes it back (`met: false`); leaving the pod or erasing the account takes the presser's with them",
  revokeProfileKey: "RULED: revocation is permanent; create a new key for the same profile to reconnect",
  revokeSession: "RULED: disconnect ends a credential without deleting memory; reconnect requires fresh consent through the login instructions in Settings",
  // the archive
  createInspiration: "deleteInspiration",
  deleteInspiration: "restoreInspiration",
  /* THE DELETED SHELF (2026-10-15). Deleting now has a real way back: the
     shelf holds the words for a month and `restoreInspiration` puts them
     back under the same id and date. */
  restoreInspiration: "deleteInspiration",
  forgetDeletedInspiration: "RULED: the shelf's own exit — a copy the person asked to be rid of before the month is up; the confirm is a second press in the shelf row, and the inspiration itself was already deleted",
  reviewInspiration: "RULED: relevance is reversible from the original in the archive using the same verb; confirmation and Later only schedule the next check, and neither deletes the original",
  updateInspiration: "RULED: an edit is its own inverse — edit it again",
  /* THE REFLECTION PAIR IS GONE, AND THIS IS THE COMMIT IT GOES IN
     (2026-10-10). `createReflection` / `deleteReflection` was a whole and
     honest pair — write an answer, remove that answer — and
     `requestReflectionQuestion` was ruled beside them. All three went with
     `components/ReflectionFlow.tsx`, their only caller, when the founder
     folded the writing-based review into one correction field: *"Typing
     happens in one place only: when you correct."*
     The entries could not outlive the verbs by even one commit. A register
     naming a partner nobody wires is finding F6 in this file's own header,
     and a register naming a verb that no longer exists is "a description of a
     product that is gone" — the words of the third test below.
     AN ANSWER IS STILL WRITTEN, by `createInspiration`: a photo moment's
     "why" travels as `input.reflections` on the capture it belongs to. Its
     way back is `deleteInspiration`, already on this register above, which
     removes the capture and the answer together — which is right, because an
     answer given at capture time is part of that capture rather than a second
     thing the person has to find and undo. */
  retryPausedReading: "RULED: restarts a reading that failed (out of credit, a provider outage) over material already kept; it writes no words of anyone's, and the reading it produces is reviewed like any other",
  retryInspirationProcessing: "RULED: resumes failed processing of already-kept material without creating another capture or answer; existing words remain editable or removable, and opening the resulting reading is a separate choice",
  presignAttachment: "RULED: one half of a single upload, not a state a person is left in",
  uploadMessageAttachment: "discardMessageAttachment",
  discardMessageAttachment: "RULED: discards a staged upload the person just removed with ×; picking the file again through ＋ is the way back, and nothing sent can be discarded (409)",
  finalizeAttachment: "RULED: the other half of that upload",
  correctAttachmentTranscript: "RULED: edit again or use original wording (a null correction); neither operation changes the recording or the retained machine transcript",
  retryAttachmentTranscript: "RULED: resumes analysis of an existing recording without creating authored content; corrections stay authoritative and the recording remains removable",
  correctImageWords: "RULED: fix again or return to the words read (a null correction); neither operation changes the image or the retained machine reading",
  retryImageWords: "RULED: resumes reading an existing image without creating authored content; a fix stays authoritative and the image remains removable",
  retryAttachmentAnalysis: "RULED: retries only failed attachment analysis, preserves the original, and never duplicates the capture; the original remains removable",
  /* EIGHT REVIEW VERBS, ALL GONE IN THE SAME COMMIT (2026-10-10):
     `startReviewSession`, `advanceReviewSession`, `chooseReviewInspiration`,
     `finishReviewSession`, `requestReviewQuestion`, `saveReviewAnswer`,
     `editReviewAnswer`, `removeReviewAnswer`, and `retryReviewProcessing`
     above them. Eight doors into the fourth product — 84 of the app's 847
     user-facing strings — which the founder's workflow design collapsed into
     one text field behind "not quite".
     Worth keeping from their rulings, because it is the argument that
     survives them: a review session created only PRIVATE metadata and
     deleting one never touched an inspiration. That is still true of what
     replaced them. A correction rides `createFeedback`, whose own entry says
     a verdict is answered by giving a different one — and the saves the
     claim was read from are not touched by any of it. */

  // what the machine concluded, and what you may say back
  updateSignal: "releaseSignal",
  releaseSignal: "updateSignal",
  /* `restoreSignal` LEFT THE REGISTER with its client wrapper (2026-10-11).
     It was a dismissal's undo, and the only surface listing dismissed
     signals was the antechamber — one of three machinery doors on the
     settings page the founder folded into the gear's dropdown. The ROUTE
     stands; what is gone is the verb this product offers. */
  createFeedback: "RULED: a verdict is answered by giving a different one, not by withdrawing it",
  answerFeedbackNovelty: "RULED: the second answer after a Yes is optional and asked once; pressing it is the whole act, and leaving it unpressed is its way back (lead, 2026-12-27)",
  keepHarvest: "RULED: keeping makes an ordinary inspiration, and that inspiration is deleted like any other; the basket's copy of the words is gone by design",
  declineHarvest: "RULED: letting a candidate go deletes its words at once (the Harvest design), so there is nothing to restore; the same sentence is not proposed again",
  updateTopOfMindEntry: "releaseTopOfMindEntry",
  releaseTopOfMindEntry: "updateTopOfMindEntry",
  reactToLine: "reactToLine",
  answerBroughtBack: "answerBroughtBack",
  reportBroughtShown: "RULED: not a choice the person makes: it notes that one of their own was in front of them, so it is asked once and not every day; it goes with the inspiration",
  reportReactionDay: "RULED: not a choice the person makes: it notes that a line their reaction keeps stood first today, so every device counts the same days; it goes with the reaction",
  dismissTopOfMindEntry: "restoreTopOfMindEntry",
  restoreTopOfMindEntry: "dismissTopOfMindEntry",
  holdTopOfMindEntry:
    "RULED: no un-holding, by the canon's design — you either keep a statement or " +
    "you say it is not you, and a toggle back through 'held' would be a third state " +
    "that means nothing. The exit is dismissTopOfMindEntry.",
  refreshTopOfMind: "RULED: regeneration is idempotent; there is no prior state to restore",
  requestPrincipleRead: "RULED: requests deduplicated background generation; existing words remain editable or removable",

  // what the machine concluded you hold to. NOTHING DECLARES ONE (founder,
  // 2026-09-08: "You cannot declare your own values. This can only be
  // generated. So remove this option."), so `declarePrinciple` is no longer a
  // verb the product offers and is not on this register. That makes removal
  // the one act here with no verb facing it, which is a ruling rather than an
  // omission: what a principle rests on is its evidence, and the evidence
  // survives removal untouched, so the way back is the next generation
  // drawing the same conclusion from the same kept memories. A verb that
  // re-declared it by hand would be exactly the door that was just closed.
  deletePrinciple:
    "RULED: a principle is earned, not written — the way back is the evidence " +
    "it rested on, which removal does not touch, and the next generation over it",
  updatePrinciple: "RULED: an edit is its own inverse",
  disputePrinciple: "undoPrincipleDispute",
  undoPrincipleDispute: "disputePrinciple",
  reorderPrinciples: "RULED: an ordering is its own inverse — move it back",

  /* ═══ ROOMS HAD A SECTION HERE, AND IT IS THE BEST CASE THIS GATE EVER
     CAUGHT ═══════════════════════════════════════════════════════════════
     Founder, 2026-10-12: "방 없애" — remove rooms.

     NINE VERBS STOOD HERE: `createGroup` and `deleteGroup`, `joinGroup` and
     `leaveGroup`, `removeGroupMember`, `renameGroup`, the three proposal
     verbs, and `refreshGroupTopOfMind`. Every client wrapper behind them is
     deleted and the nine route files that answered them are gone.

     WHY IT MATTERS THAT THIS SECTION EXISTED. `createGroup` had already left
     it, and the reason is the argument the whole room removal rests on: the
     pair READ as satisfied — create a room, delete a room — but the create
     half was reachable only from a form NOTHING OPENED, so this register was
     describing a verb the product did not offer and passing because
     unreachable code named it. That is the exact shape this gate exists to
     catch, and it was hiding inside the gate.

     Then `deleteGroup` stood alone with a ruling that read: "a room is
     joined, never made — the way back into one you left is the invite link
     that put you in it, which `?join=<code>` still honours." That sentence
     was true and it was the problem. Joining was the only door left; you
     could not leave, rename, invite, or close, because `SpaceSettings` — the
     panel holding all four — could not mount. Shown that, the founder cut
     rooms rather than rebuild the exits, and `?join=` honours nothing now. */
  // TALKING, AFTER THE SURFACE WAS CUT BACK (2026-10-10). Founder: "So the
  // talk with Waka experience is the most confusing chat experience ever with
  // so many different buttons that I have no idea what its supposed to do."
  // Three wrappers went with the controls that called them, so three entries
  // changed shape here. This gate is why they could not go quietly: a
  // register naming a partner nobody wires is the F6 shape all over again.
  /* ERASING ONE IS BACK, AND IT IS BACK WHERE THE NOTE SAID TO PUT IT.
     `deleteConversation` was removed with the `···` menu inside the
     conversation you were reading — the only thing calling it, and a place
     where "delete" sat one slip from "send". Its tombstone said it belonged
     beside the row in the LIST of conversations, and that list now exists:
     `components/ConversationsOverlay`, one of the three things the left
     corner opens over the world. So the pair is whole again rather than
     RULED, which is the outcome this gate was holding the question open
     for. */
  createConversation: "deleteConversation",
  /* 2026-12-26: a chat opened from a line is made at once so WAKA can ask its
     opening question. It is a chat like any other and is erased the same way;
     until the person answers, it is not listed among past chats at all. */
  openConversationWithQuestion: "deleteConversation",
  /* SAVING A MESSAGE'S WORDS FROM THE CHAT (2026-12-26) adds no verb: the
     panel calls `createInspiration`, whose partner is `deleteInspiration`
     on the save itself. */
  deleteConversation: "createConversation",
  requestConversationReply: "stopConversationReply",
  stopConversationReply: "RULED: stops an in-flight reply. Retry reply is available only for failed attempts; a stopped reply stays stopped and the composer remains available.",
  saveConversationMessage: "RULED: authored conversation messages are immutable; confirm deletion of the conversation to erase them, never automatically create a belief",
  /* EIGHT ROOM VERBS LEFT THIS REGISTER ON 2026-10-12. Founder: "방 없애" —
     remove rooms. `joinGroup`/`leaveGroup` were each other's way back,
     `removeGroupMember` pointed at `joinGroup`, `renameGroup` was ruled its
     own inverse, `createGroupProposal`/`affirmGroupProposal` both faced
     `declineGroupProposal`, and `refreshGroupTopOfMind` was ruled
     idempotent "the same, for a room". Every one of those pairings was
     honest and every client wrapper behind them is deleted.

     THE REGISTER'S OWN LESSON ABOUT ROOMS, worth keeping because it is why
     this gate exists: `createGroup` once satisfied its pairing with
     `deleteGroup` only because an UNREACHABLE sheet referenced it — a
     register describing a verb the product did not offer, passing because
     dead code named it. A pairing is only as true as the door in front of
     it, which is the whole argument the room removal rests on. */

  // you, and what can speak as you
  signup: "RULED: the account's own end is deleteAccount, behind a typed confirmation",
  fetchSignupAdmission: "RULED: configured bootstrap issues a short-lived signed nonce cookie, not an account or memory write. Leave the surface or let the nonce expire; explicit retry gets a fresh nonce and never replays or refunds verification or creation claims.",
  changePassword: "RULED: the holder can change the password again with the current password. Revoked sessions require a fresh sign-in.",
  /* THE FIRST VISIT'S PASSKEYS (2026-11-29). `registerPasskey` went with
     the first visit's web screen (2026-12-15); signing in with one stays. */
  answerPasswordFirst: "RULED: a sign in, so the way back is signing out. Coming in without the password takes public saves and the seat, and says so in a sentence before it is pressed (`PasswordFirst`); the code gives the seat back.",
  finishPasswordFirstInApp: "RULED: the same answer from the installed app; see `answerPasswordFirst`.",
  signInWithPasskey: "RULED: the way back is signing out, exactly as for login; the passkey proves a session and changes nothing else.",
  /* `endConnection` WENT WITH THE CONNECTIONS LIST (2026-10-11), and that
     leaves `login` without the partner it named. The honest reading is not
     that signing in has no way back — it is that ending a SESSION FROM
     ANOTHER DEVICE is no longer a thing this product offers, so the way
     back from signing in is signing out, which `logout` is. Founder, on
     the settings page: "remove anything that is not absolutely necessary";
     connections govern people-to-people reading and the product has had no
     people-to-people surface since rooms were removed. */
  login:
    "RULED: the way back is signing out. `logout` in `lib/api/auth.ts` is " +
    "wired through the auth context and reachable from the gear on every " +
    "screen — it is not NAMED here as the partner because this file " +
    "discovers verbs by the shared write helpers (`postJson` and friends) " +
    "and `logout` reaches the network through `apiFetch` directly. That is " +
    "a blind spot in the discovery, not a missing exit, and it is written " +
    "down rather than worked around so the next person does not read the " +
    "ruling as a claim that signing in has no inverse.",
  updateAuthProfile: "RULED: an edit is its own inverse",
  updateAuthPreferences: "RULED: an edit is its own inverse",
  addInspirationReflection: "RULED: a reflection belongs to its saved inspiration; deleting or editing that save in Saves is the way back",
  markListOpened: "RULED: records that this reader opened a shared list so its unread light turns off; opening is a read receipt with no unread toggle",
  dismissBroadcastItem: "RULED: passing moves a broadcasted inspiration into Archived, where Save promotes it into Saved",
  createAdminCohortList: "archiveAdminCohortList",
  broadcastToAdminCohorts: "archiveAdminCohortList",
  extractAdminBroadcastCards:
    "RULED: stateless draft helper; writes nothing on the server. Replacing existing draft cards offers one-click Undo in the editor, and nothing reaches students until Share is confirmed.",
  addAdminCohortMembers: "removeAdminCohortMember",
  addAdminCohortMembersByProfileIds: "removeAdminCohortMember",
  removeAdminCohortMember: "addAdminCohortMembers",
  updateAdminCohortList: "RULED: an edit is its own inverse",
  publishAdminCohortList: "archiveAdminCohortList",
  archiveAdminCohortList: "publishAdminCohortList",
  createCohortList: "archiveCohortList",
  updateCohortList: "RULED: an edit is its own inverse",
  publishCohortList: "archiveCohortList",
  archiveCohortList: "publishCohortList",
  registerPushDevice: "unregisterPushDevice",
  unregisterPushDevice: "registerPushDevice",
  previewAdminPushAudience: "RULED: read-only POST computing deduplicated active device counts for an audience selection; writes nothing",
  sendAdminPush: "RULED: a push notification already delivered to phones cannot be unsent; the composer requires an explicit confirmation step with live reach preview and deduplicates retries by requestId",
  sendAdminSelfTestPush: "RULED: sends a diagnostic test notification only to the requesting admin's own registered phone(s) and writes no cohort broadcast record",
  decideOAuthRequest: "revokeOAuthGrant",
  revokeOAuthGrant: "decideOAuthRequest",
  /* `pinConversationInspiration` LEFT THE REGISTER with its client
     wrapper. Founder: "let's get rid of the side part and referencing
     inspiration ... it's too complicated right now." The ROUTE is live
     and tested; this register watches the verbs the PRODUCT offers, and
     the product offers none that reaches it. If the panel comes back, so
     does the entry — its ruling was that the same call with `null` is its
     own way back. */

  /* THE KEEPER'S KEYS AND THE SIBLING GRANTS left the register together
     (2026-10-11). Both were tables of credentials on the settings page — a
     developer surface on a consumer product's account screen — and the
     founder's instruction was "remove anything that is not absolutely
     necessary". `createAgentKey` AND `revokeAgentKey` HAVE NOW LEFT TOO
     (2026-10-12), and this paragraph said the opposite until today: it
     claimed the mint "STAYS, and is still minted when an agent is made".

     It stopped being minted when the secret it produced was found to be
     discarded by the line that produced it, while listing and revoking
     lived on a panel that could never mount — a credential nobody could
     hold, see or revoke, that the middleware nonetheless honoured. With
     no caller left, `verbsOffered` skips both (their only occurrence is
     their own declaration), so the pair leaves the register the same way
     `pinConversationInspiration` did. The ROUTES are live and tested, and
     `DELETE` is the only way to retire the rows minted while the secret
     WAS displayed; what went is the
     client wrappers that only that UI called. */


  /* THE GARDENER'S ASKS went with the third machinery door (2026-10-11).
     `resolveSignalDuplicate`'s ruling is kept here in spirit because it is
     the best of the three and would be true again if the surface returns:
     both answers are standing by design, a merge retires without deleting,
     and the record itself is the way back. */
};

describe("every verb has a way back, or a reason it does not", () => {
  it('discovers delegated writes without treating delegated reads or cycles as writes',()=>{
    expect(exportedWriters('async function writeWindow(){return postJson<number>("owned");} async function readWindow(){return getJson("owned");} function cycle(){return cycle();} export async function save(){return writeWindow();} export async function read(){return readWindow();} export function empty(){return cycle();}')).toEqual(['save']);
  });
  it("has no verb missing from the register", () => {
    const missing = verbsOffered().filter((v) => !(v in REGISTER));
    expect(
      missing,
      "these verbs change something and are not on the register. A verb is a " +
        "door; before it ships, somebody has to decide whether it swings both " +
        "ways. Add the partner the product wires, or a `RULED:` line saying why " +
        "there is none and where the other exit is.",
    ).toEqual([]);
  });

  it("names no partner the product does not actually wire", () => {
    /* THE ONE THAT WOULD HAVE CAUGHT F6. `releaseSignal` existed in `lib/api`
       and nothing called it, so the signal's lock had a partner on paper and
       no way back on screen. A partner has to be a verb the product OFFERS,
       not one that merely exists. */
    const offered = new Set(verbsOffered());
    const broken: string[] = [];
    for (const [verb, partner] of Object.entries(REGISTER)) {
      if (partner.startsWith("RULED:")) continue;
      if (!offered.has(verb)) continue;
      if (!offered.has(partner)) broken.push(`${verb} → ${partner}`);
    }
    expect(
      broken,
      "these name a way back that the product does not wire. The verb ships and " +
        "its partner does not, which is how a person gets locked into a state " +
        "with no exit — exactly the shape of finding F6.",
    ).toEqual([]);
  });

  it("keeps no entry for a verb that no longer exists", () => {
    const offered = new Set(verbsOffered());
    const stale = Object.keys(REGISTER).filter((v) => !offered.has(v));
    expect(
      stale,
      "these are on the register and the product no longer offers them. A " +
        "register describing verbs that are gone is a description of a product " +
        "that is gone.",
    ).toEqual([]);
  });
});
