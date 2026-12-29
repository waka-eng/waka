/**
 * ═══ CAN THIS PHONE MAKE THE FILM? (`/season-film/try`) ════════════════════
 *
 * One address, opened on a real phone: an invented person's film plays, the
 * phone makes the file, they press Post or Save, and it says what happened, with
 * a button that copies it. No sign-in, no server, and nothing is sent: the words
 * go wherever the person pastes them.
 *
 * NOT IN PRODUCTION, AND NOT CLOSED THERE EITHER: ABSENT. `main.tsx` names this
 * file only where the build says `VITE_FILM_TRY=1`, and `film-try-absent.test`
 * builds the app without it and looks for what is written here. That is also why
 * its words are here, in Korean alone, and not in the catalogue everybody loads.
 */
import { useEffect, useRef, useState } from "react";

import { BackChevron } from "../components/BackChevron";
import { LoadingHome } from "../components/LoadingHome";
import type { ReportShown } from "../lib/report-parts";
import { FilmStage, type FilmTold } from "./SeasonFilm";
import pool from "../film/try/pool.jpg";
import vend from "../film/try/vend.jpg";
import wash from "../film/try/wash.jpg";

/** Drawn by us, and nobody's. */
const PICTURES = { pool, wash, vend };
const PERSON: ReportShown = { state: "ready", pages: [], titles: [], missing: null, more: false, quiet: false, film: { season: "winter", scene: "밤 열한 시에 여는 꽃집", credits: [
  { words: "종강 날 빈 강의실", kind: "place", photo: null }, { words: "마감 십 분 전 수영장", kind: "place", photo: "pool" }, { words: "불 하나 켜 둔 빨래방", kind: "place", photo: "wash" },
  { words: "사람 막 나간 데가 좋다", kind: "said", photo: null }, { words: "눈 오는데 자판기만 켜져 있다", kind: "said", photo: "vend" },
] } };

async function pictures(): Promise<Map<string, HTMLCanvasElement>> {
  const come = await Promise.all(Object.entries(PICTURES).map(async ([id, src]) => {
    const image = new Image(), sheet = document.createElement("canvas");
    image.src = src;
    try { await image.decode(); } catch { return []; }
    sheet.width = image.naturalWidth; sheet.height = image.naturalHeight;
    sheet.getContext("2d")?.drawImage(image, 0, 0);
    return [[id, sheet] as const];
  }));
  return new Map(come.flat());
}

const WHAT = { film: "영상이 만들어졌어요", picture: "영상은 안 되고 사진으로 나왔어요", nothing: "아무것도 못 만들었어요" } as const;
interface Heard { made: Extract<FilmTold, { made: unknown }> | null; sent: string | null; kept: string | null }
const linesOf = ({ made, sent, kept }: Heard, seen: number): string[] => [
  `결과: ${made ? WHAT[made.made] : "아직 만들고 있어요"}`,
  ...(made ? [`걸린 시간: ${(made.ms / 1000).toFixed(1)}초`, `크기: ${(made.size / 1_000_000).toFixed(1)}MB`] : []),
  `올리기: ${sent ?? "아직 안 눌렀어요"}`,
  `저장: ${kept ?? "아직 안 눌렀어요"}`,
  ...(made?.why ? [`문제: ${made.why}`] : []),
  `사진: ${seen}장`,
  `브라우저: ${navigator.userAgent}`,
];

export default function FilmTry(): JSX.Element {
  const [photos, setPhotos] = useState<Map<string, HTMLCanvasElement> | null>(null), [open, setOpen] = useState(false), [copied, setCopied] = useState<boolean | null>(null);
  const [heard, setHeard] = useState<Heard>({ made: null, sent: null, kept: null });
  const words = useRef<HTMLParagraphElement>(null);
  useEffect(() => { void pictures().then(setPhotos); }, []);
  const hear = (what: FilmTold) => {
    setCopied(null);
    if ("made" in what) { setHeard({ made: what, sent: null, kept: null }); return; }
    if ("kept" in what) setHeard(before => ({ ...before, kept: what.kept ? "저장을 시작했어요" : "안 됐어요" }));
    else setHeard(before => ({ ...before, sent: what.sent === "handed" ? "공유 창이 열렸고 앱으로 보냈어요" : what.sent === "closed" ? "공유 창이 열렸고 그냥 닫았어요" : `공유 창이 안 열렸어요 (${what.sent})` }));
    setOpen(true);
  };
  if (!photos) return <LoadingHome />;
  const lines = linesOf(heard, photos.size);
  const copy = async () => {
    try { await navigator.clipboard.writeText(lines.join("\n")); setCopied(true); }
    catch { setCopied(false); if (words.current) window.getSelection()?.selectAllChildren(words.current); }
  };
  return <>
    {/* It stays as it is under the answer: the file it made is not made again. */}
    <div hidden={open}><FilmStage report={PERSON} photos={photos} name="서이" locale="ko-KR" scope={null} onLeave={() => setOpen(true)} told={hear} /></div>
    {open ? <main className="waka-film waka-film--lines" lang="ko">
      <div className="waka-film-column">
        <h1>이 폰에서 해 본 결과</h1>
        <p>복사해서 보내 주세요. 저절로 보내지는 건 없어요. 인스타그램에 올려 봤다면 잘 나왔는지도 같이 적어 주세요.</p>
        <p className="waka-film-tried" ref={words}>{lines.map(line => <span key={line}>{line}</span>)}</p>
        <p role="status">{copied === null ? null : copied ? "복사했어요." : "복사가 안 됐어요. 위 글을 길게 눌러 복사해 주세요."}</p>
      </div>
      <div className="waka-film-bar"><BackChevron locale="ko-KR" className="waka-home-bar-round waka-home-bar-back" onBack={() => setOpen(false)} />
        <div className="waka-film-acts"><button type="button" onClick={() => void copy()}>복사</button></div></div>
    </main> : null}
  </>;
}
