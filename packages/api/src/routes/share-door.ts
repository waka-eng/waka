/**
 * POST /api/share-door — THE PHONE'S SHARE SHEET (goal `the-week-comes-home`,
 * plan G2). The body is what was shared, and the save is private (ruling 1). The
 * Shortcut asks nothing (2026-12-29); `?to=cohort` still puts one in the holder's
 * cohort while cohorts are on, and nothing WAKA makes sends it.
 *
 * FOR EVERYBODY WITH AN ACCOUNT (2026-12-29); it was open only while cohorts were.
 *
 * Opened by one kind of key only, made for this and good for nothing else:
 * `keeperKeyMayPass` lets a `waka_share_` key reach this path and no other,
 * and this route refuses everyone but that key. The save itself goes through
 * the ordinary save route, with a body built here, so nothing the phone sends
 * can name a source, a principle, a question or another profile.
 *
 * It answers with one plain sentence, which the Shortcut shows as it is.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';

import { AttachmentUploadCapacityError, recordAttachmentUpload } from '../lib/attachment-uploads.js';
import { getAttachmentsBucket } from '../lib/attachment-storage.js';
import { cohortsAvailable, listCohortsFor, listMoments, placeInCohort, readOwnPlacement } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import type { AttachmentHead } from '../lib/inspiration-attachments.js';
import { requireAuth, type AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { momentAt } from '../lib/moment-clock.js';
import { pictureWithoutMetadata } from '../lib/picture-metadata.js';
import { readBrought } from '../../../web/src/lib/many-notes.js';
import { linksIn, putPicture, readPictureKind, readSharedWords, sameShareAlready, SHARE_DOOR_MAX_BYTES, SHARED_WORDS_MAX, sharedPictureKey, SHARES_AN_HOUR, sharedThisHour, type PutPicture } from '../lib/share-door.js';
import { createInspirationsRoutes } from './inspirations.js';

const SAID = {
  saved: { en: 'Saved. Only you can see it.', ko: '저장했어요. 나만 볼 수 있어요.' },
  inCohort: { en: 'Saved as public. The people in your program and those who run it can see it.', ko: '공개로 저장했어요. 같은 프로그램 사람들과 운영진이 봐요.' },
  tooBig: { en: 'That is too big to send. Make it smaller and share it again.', ko: '너무 커서 보내지 못했어요. 크기를 줄여서 다시 공유해 주세요.' },
  tooLong: { en: 'Those words are too long to save at once. Share them in two parts.', ko: '한 번에 저장하기엔 글이 길어요. 둘로 나눠서 공유해 주세요.' },
  unreadable: { en: 'Only a picture, a link or words can be sent from here.', ko: '여기서는 사진, 링크, 글만 보낼 수 있어요.' },
  others: { en: 'A chat with someone else’s words in it stays out, so this was not saved. Your chat with yourself is fine.', ko: '다른 사람 말이 섞인 대화는 저장하지 않아요. ‘나와의 채팅’은 괜찮아요.' },
  unsure: { en: 'I can’t tell if you wrote all of this chat, so it was not saved. Open WAKA and paste it under Settings, Bring in from other apps.', ko: '이 대화를 모두 직접 썼는지 알 수 없어서 저장하지 않았어요. WAKA 설정의 ‘다른 앱에서 가져오기’에 붙여 넣어 주세요.' },
  busy: { en: 'Too many pictures this hour. Try again later.', ko: '한 시간에 보낼 수 있는 사진을 다 보냈어요. 나중에 다시 해 주세요.' },
  notSaved: { en: 'That was not saved. Share it again.', ko: '저장하지 못했어요. 다시 공유해 주세요.' },
  often: { en: 'A lot came in this hour, so this was not saved. Try again later.', ko: '한 시간에 보낼 수 있는 만큼 다 보냈어요. 나중에 다시 해 주세요.' },
  ended: { en: 'This is no longer connected to WAKA. Connect it again in Settings.', ko: 'WAKA와 연결이 끊겨 있어요. 설정에서 다시 연결해 주세요.' },
  wrongKey: { en: 'Make a new key in WAKA for sharing.', ko: 'WAKA에서 공유용 키를 새로 만들어 주세요.' },
} as const;

export interface ShareDoorDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  put?: PutPicture;
  attachmentHead?: AttachmentHead;
  now?: () => number;
}

export function createShareDoorRoutes(deps: ShareDoorDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const say = (c: Context<AuthEnv>, what: keyof typeof SAID, status: 200 | 201 | 403 | 404 | 413 | 415 | 422 | 429 | 502) =>
    c.text(SAID[what][c.get('session').profile.preferredLocale === 'ko-KR' ? 'ko' : 'en'], status);

  /* A key they ended, or never had: the phone shows whatever is answered, and what
     `requireAuth` answers is for programs. Nobody is known here, so it is in both languages. */
  routes.use('*', async (c, next) => {
    await next();
    if (c.res.status === 401) c.res = new Response(`${SAID.ended.ko}\n${SAID.ended.en}`, { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-store' } });
  });
  routes.use('*', deps.authMiddleware ?? requireAuth);

  /* The save, by the ordinary route, as the person: a share from their own
     phone is theirs, so the creature answers it like any other. */
  const save = async (session: AuthenticatedSession, body: object): Promise<string | null> => {
    const person: AuthenticatedSession = { sessionId: session.sessionId, account: session.account, profile: session.profile };
    const response = await createInspirationsRoutes({ getDatabase, attachmentHead: deps.attachmentHead,
      authMiddleware: async (c, next) => { c.set('session', person); await next(); } })
      .request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, arrivedVia: 'share' }) });
    if (!response.ok) return null;
    return ((await response.json()) as { inspiration: { id: string } }).inspiration.id;
  };

  routes.post('/', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const session = c.get('session');
    if (!session.keyScoped || session.keeperAccess !== 'share') return say(c, 'wrongKey', 403);
    if (Number(c.req.header('content-length') ?? 0) > SHARE_DOOR_MAX_BYTES) return say(c, 'tooBig', 413);
    const sent = new Uint8Array(await c.req.arrayBuffer());
    if (sent.byteLength > SHARE_DOOR_MAX_BYTES) return say(c, 'tooBig', 413);
    /* A picture is kept without where and with what it was taken (G12);
       words and anything else pass through as they came. */
    const bytes = pictureWithoutMetadata(sent);

    const db = getDatabase(), profileId = session.profile.id, now = deps.now?.() ?? Date.now();
    const picture = readPictureKind(bytes);
    const words = picture ? null : readSharedWords(bytes);
    if (!picture && !words) return say(c, 'unreadable', 415);
    /* A CHAT WITH SOMEBODY ELSE'S WORDS IS NOT TAKEN (2026-12-29), by the import's
       own reader and no second rule. One only one person wrote in may be theirs
       or somebody they never answered: the import asks, and nothing here can. */
    const chat = words ? readBrought(words.slice(0, SHARED_WORDS_MAX * 2), session.profile.name) : null;
    if (chat?.kind === 'others') return say(c, 'others', 422);
    if (chat?.kind === 'many' && chat.chat && !chat.notes.length) return say(c, 'unreadable', 415);
    if (chat?.kind === 'many' && chat.chat && !chat.sure) return say(c, 'unsure', 422);
    /* They were words, and it said only words can be sent (2026-12-29). */
    if (words && words.length > SHARED_WORDS_MAX) return say(c, 'tooLong', 413);

    let id = await sameShareAlready(db, profileId, picture ? { bytes } : { text: words! }, now);
    const again = Boolean(id);
    if (!again && await sharedThisHour(db, profileId, now) >= SHARES_AN_HOUR) return say(c, 'often', 429);
    if (!id && picture) {
      const key = sharedPictureKey(profileId, bytes, picture);
      try {
        /* Counted against the hour's uploads, and recorded so an upload whose save fails is swept. */
        if (!await recordAttachmentUpload(db, { key, size: bytes.byteLength, accountId: session.account.id, profileId, expiresAt: new Date(Date.now() + 5 * 60_000) })) return say(c, 'notSaved', 404);
        await (deps.put ?? putPicture)({ bucket: getAttachmentsBucket(), key, contentType: picture.contentType, bytes });
      } catch (error) {
        return error instanceof AttachmentUploadCapacityError ? say(c, 'busy', 429) : say(c, 'notSaved', 502);
      }
      id = await save(session, { text: '', kind: 'image', attachments: [{ type: 'image', key, contentType: picture.contentType, size: bytes.byteLength }] });
    } else if (!id) {
      const links = linksIn(words!);
      id = await save(session, { text: words, ...(links.length ? { kind: 'link', attachments: links.map((url) => ({ type: 'link', url })) } : {}) });
    }
    if (!id) return say(c, 'notSaved', 502);

    /* Asked for each time and never remembered here. If it cannot be put
       there, the save stands and the answer says only they can see it. */
    if (cohortsAvailable() && c.req.query('to') === 'cohort') {
      const cohort = (await listCohortsFor(db, profileId))[0];
      if (cohort && await placeInCohort(db, { profileId, inspirationId: id, groupId: cohort.id, momentId: momentAt(await listMoments(db, cohort.id, profileId), now)?.id ?? null }) === 'ok') {
        return say(c, 'inCohort', again ? 200 : 201);
      }
    }
    /* Sent before, and made public since: "only you can see it" would be untrue. */
    if (again) for (const cohort of await listCohortsFor(db, profileId)) {
      if ((await readOwnPlacement(db, { profileId, inspirationId: id, groupId: cohort.id }))?.inCohort) return say(c, 'inCohort', 200);
    }
    return say(c, 'saved', again ? 200 : 201);
  });

  return routes;
}
