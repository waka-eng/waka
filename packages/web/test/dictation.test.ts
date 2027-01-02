// @vitest-environment jsdom
/**
 * SPEAKING INTO A NOTE, AND NOT LOSING WHAT IS ALREADY IN IT.
 *
 * Founder: "is it not possible to do speech to text easily, or is audio the
 * only easy way to record?" It is, and `use-dictation.ts` carries the
 * argument for why it is the better default. What that file has to get
 * right is narrower than the argument, and it is all about not losing
 * words:
 *
 *   AN ENGINE EMITS A GROWING GUESS and then a final for each utterance.
 *   Appending every event produces "I I think I think we" — the stutter
 *   every naive integration ships with.
 *
 *   WORDS ALREADY TYPED SURVIVE. Somebody may press the microphone
 *   mid-sentence; the spoken text joins what is there rather than
 *   replacing it, with exactly one space and never inside a word.
 *
 *   TWO ENGINE "ERRORS" ARE NOT ERRORS. `no-speech` fires when somebody
 *   opens the microphone and thinks for a moment; `aborted` fires when
 *   they stop it themselves. Reporting either would put a failure under a
 *   note for doing nothing wrong.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `window.SpeechRecognition`,
 * `MediaRecorder`, and `lib/api` (`transcribeSpokenAudio`) — browser media
 * APIs that jsdom does not implement and the HTTP boundary to Gemini 3.5
 * Transcribe so no audio leaves the machine. Nothing of the hook under test is
 * mocked; `useDictation` and `dictationAvailable` are the whole subject.
 */
import { IDBFactory } from "fake-indexeddb";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api";
import { loadDictationClips, putDictationClip, removeDictationClip } from "../src/lib/dictation-clip-store";
import { dictationAvailable, liveRoad, useDictation, type DictationOptions } from "../src/lib/use-dictation";

const mockTranscribe = vi.hoisted(() => vi.fn<(audio: Blob, contentType: string, signal?: AbortSignal) => Promise<string>>());
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<typeof import("../src/lib/api")>()),
  transcribeSpokenAudio: mockTranscribe,
}));

type Listener = ((event: unknown) => void) | null;

/** The engine a browser would supply, with the wires brought out. */
class FakeEngine {
  static live: FakeEngine | null = null;
  lang = "";
  continuous = false;
  interimResults = false;
  started = false;
  aborted = false;
  onresult: Listener = null;
  onerror: Listener = null;
  onend: (() => void) | null = null;
  constructor() { FakeEngine.live = this; }
  start() { this.started = true; }
  stop() { this.started = false; this.onend?.(); }
  abort() { this.aborted = true; this.started = false; }

  /**
   * Emit one utterance's worth of results, the way a real engine does.
   *
   * `results` IS CUMULATIVE AND `resultIndex` IS WHERE THE NEW ONES START —
   * that is the part of this API that is easy to fake wrongly, and faking
   * it wrongly produces a test that fails against correct code. A second
   * utterance arrives as a TWO-entry list with `resultIndex: 1`, not as a
   * one-entry list; the earlier entries are padded here so the hook's
   * `for (at = resultIndex; at < results.length)` has something to walk.
   */
  say(parts: Array<{ text: string; final: boolean }>, resultIndex = 0) {
    const earlier = Array.from({ length: resultIndex }, () =>
      Object.assign([{ transcript: "" }], { isFinal: true }),
    );
    const fresh = parts.map((part) =>
      Object.assign([{ transcript: part.text }], { isFinal: part.final }),
    );
    this.onresult?.({ resultIndex, results: [...earlier, ...fresh] });
  }
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as { indexedDB?: IDBFactory }).indexedDB = new IDBFactory();
  FakeEngine.live = null;
  (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = FakeEngine;
});
afterEach(() => {
  for (const root of mounted.splice(0)) act(() => root.unmount());
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  liveRoad.on = true;
  mockTranscribe.mockReset();
  vi.restoreAllMocks();
});

/* A HOOK HARNESS IN SIX LINES, rather than a dependency. This package
   mounts components with `react-dom/client` everywhere else and has no
   testing-library in it; adding one for a hook with no DOM of its own
   would be a new dependency to buy a `renderHook`. */
const mounted: Root[] = [];
function dictate(before = "", options?: DictationOptions) {
  let text = before;
  let latest!: ReturnType<typeof useDictation>;
  const onText = vi.fn((next: string) => { text = next; });
  function Probe(): ReactNode {
    latest = useDictation(() => text, onText, "en-US", options);
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  mounted.push(root);
  act(() => root.render(createElement(Probe)));
  return {
    onText,
    read: () => text,
    /** Read fresh each time: the hook's value is replaced on every render. */
    get now() { return latest; },
    render: () => act(() => root.render(createElement(Probe))),
    unmount: () => act(() => root.unmount()),
  };
}

describe("speaking into a note", () => {
  it("is absent where the browser cannot transcribe, rather than broken", () => {
    expect(dictationAvailable()).toBe(true);
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    expect(dictationAvailable()).toBe(false);
  });

  it("asks for a continuous session with interim results, in the reader's language", () => {
    const d = dictate();
    act(() => d.now.start());
    expect(FakeEngine.live!.started).toBe(true);
    expect(FakeEngine.live!.continuous).toBe(true);
    expect(FakeEngine.live!.interimResults).toBe(true);
    expect(FakeEngine.live!.lang).toBe("en-US");
    expect(d.now.listening).toBe(true);
  });

  /* THE STUTTER CASE. A real engine emits the same utterance several times,
     growing, before marking it final. */
  it("replaces the growing guess instead of appending every version of it", () => {
    const d = dictate();
    act(() => d.now.start());
    act(() => FakeEngine.live!.say([{ text: "I think", final: false }]));
    expect(d.read()).toBe("I think");
    act(() => FakeEngine.live!.say([{ text: "I think we", final: false }]));
    expect(d.read()).toBe("I think we");
    act(() => FakeEngine.live!.say([{ text: "I think we should go", final: true }]));
    expect(d.read()).toBe("I think we should go");
    /* And the NEXT utterance builds on the settled one rather than wiping
       it — the second half of the same bug. */
    act(() => FakeEngine.live!.say([{ text: " tomorrow", final: false }], 1));
    expect(d.read()).toBe("I think we should go tomorrow");
  });

  it("joins what was already typed with exactly one space, and never mid-word", () => {
    const typed = dictate("dusk on the hill");
    act(() => typed.now.start());
    act(() => FakeEngine.live!.say([{ text: "and the light went", final: true }]));
    expect(typed.read()).toBe("dusk on the hill and the light went");

    /* Already ends in a space: no second one. */
    const spaced = dictate("dusk on the hill ");
    act(() => spaced.now.start());
    act(() => FakeEngine.live!.say([{ text: "and the light went", final: true }]));
    expect(spaced.read()).toBe("dusk on the hill and the light went");

    /* Empty note: no leading space. */
    const blank = dictate("");
    act(() => blank.now.start());
    act(() => FakeEngine.live!.say([{ text: "the light went", final: true }]));
    expect(blank.read()).toBe("the light went");
  });

  it("says nothing when somebody opens the microphone and thinks, or stops it themselves", () => {
    const d = dictate();
    act(() => d.now.start());
    act(() => FakeEngine.live!.onerror?.({ error: "no-speech" }));
    expect(d.now.error).toBe("");
    act(() => FakeEngine.live!.onerror?.({ error: "aborted" }));
    expect(d.now.error).toBe("");
  });

  it("separates a blocked microphone from a failure, because the fix is different", () => {
    const denied = dictate();
    act(() => denied.now.start());
    act(() => FakeEngine.live!.onerror?.({ error: "not-allowed" }));
    expect(denied.now.error).toBe("dictation-denied");
    expect(denied.now.listening).toBe(false);

    const broken = dictate();
    act(() => broken.now.start());
    act(() => FakeEngine.live!.onerror?.({ error: "network" }));
    expect(broken.now.error).toBe("dictation-failed");
  });

  /* A NOTE THAT CLOSES ABORTS (review, 2026-11-09): `stop` asks the engine
     for one more final, which would land in whatever note is open next.
     `abort` ends the session and drops anything it still sends; the words
     already written stay where they are. */
  it("drops whatever an aborted session still sends, and keeps what it had written", () => {
    const d = dictate();
    act(() => d.now.start());
    const old = FakeEngine.live!;
    act(() => old.say([{ text: "kept words", final: true }]));
    act(() => d.now.abort());
    expect(old.aborted).toBe(true);
    expect(d.now.listening).toBe(false);
    act(() => old.say([{ text: "kept words and a late tail", final: true }]));
    expect(d.read(), "a late result wrote after abort").toBe("kept words");
  });

  /* 2026-12-30: a word is put right the moment the listening ends, and the
     engine's last final comes after it. */
  it("never writes over words put right after it ended, and still brings what was said last", () => {
    const d = dictate("before."), said = (text: string, final: boolean) => act(() => FakeEngine.live!.say([{ text, final }]));
    act(() => d.now.start()); said("the bacon said nobody", false);
    act(() => d.now.stop());
    act(() => d.onText("before. the baker said nobody"));
    said("the bacon said nobody rushes", true);
    expect(d.read()).toBe("before. the baker said nobody rushes");
    const e = dictate();
    act(() => e.now.start()); said("a bacon", false); act(() => e.now.stop());
    act(() => e.onText("a baker")); said("a bacon", true);
    expect(e.read(), "the last final put the misheard word back").toBe("a baker");
    /* the final is often the sentence heard again: a capital, a full stop, a word joined */
    for (const [heard, fixed, last, kept] of [
      ["the bacon said", "the baker said", "The bacon said nobody rushes.", "the baker said nobody rushes."],
      ["a bacon", "a baker", "a bacon rises", "a baker rises"],
      ["반주는 재촉", "반죽은 재촉", "반주는 재촉할 수 없다", "반죽은 재촉할 수 없다"],
      ["a lot of bacon there", "a lot of bread there", "Alot of bacon there today", "a lot of bread there today"],
      ["the bacon said", "the baker said", "The bacon said.", "the baker said"],
      ["the bacon said", "", "the bacon said nobody", ""],
    ] as const) {
      const g = dictate();
      act(() => g.now.start()); said(heard, false); act(() => g.now.stop());
      act(() => g.onText(fixed)); said(last, true);
      expect(g.read(), `${heard} / ${last}`).toBe(kept);
    }
    const f = dictate();
    act(() => f.now.start()); said("one more", false); act(() => f.now.stop()); said("one more thing", true);
    expect(f.read(), "untouched words lost their end").toBe("one more thing");
  });

  /* THE ENGINE ENDS ON ITS OWN after a long silence, even in continuous
     mode. The words stay; the button goes back to offering. Restarting
     automatically would be a microphone that will not switch off. */
  it("stops listening when the engine ends by itself, and keeps every word", () => {
    const d = dictate();
    act(() => d.now.start());
    act(() => FakeEngine.live!.say([{ text: "a whole thought", final: true }]));
    act(() => FakeEngine.live!.onend?.());
    expect(d.now.listening).toBe(false);
    expect(d.read()).toBe("a whole thought");
  });

  /* ABORT, NOT STOP, ON UNMOUNT: stopping asks for one more final result,
     which would arrive after the component is gone. */
  it("releases the microphone on unmount without asking for a last result", () => {
    const d = dictate();
    act(() => d.now.start());
    const live = FakeEngine.live!;
    d.unmount();
    expect(live.aborted).toBe(true);
  });
});

/* PAUSE AND DISCARD (founder meeting, 2026-11-20: after a recording
   "there's no way to delete it ... And also pause."). */
describe("pausing and discarding what was said", () => {
  it("pauses with the view still up, resumes after the words already said, and discard puts back what was there before", () => {
    const d = dictate("Before.");
    act(() => d.now.start());
    act(() => FakeEngine.live!.say([{ text: "one", final: true }]));
    expect(d.read()).toBe("Before. one");
    act(() => d.now.pause());
    expect(d.now.listening).toBe(false);
    expect(d.now.held).toBe(true);
    expect(d.now.active).toBe(true);
    act(() => d.now.resume());
    expect(d.now.listening).toBe(true);
    expect(d.now.held).toBe(false);
    act(() => FakeEngine.live!.say([{ text: "two", final: true }]));
    expect(d.read()).toBe("Before. one two");
    act(() => d.now.discard());
    expect(d.read()).toBe("Before.");
    expect(d.now.active).toBe(false);
    expect(FakeEngine.live!.aborted).toBe(true);
  });

  it("Done after a pause keeps the words and closes the view", () => {
    const d = dictate();
    act(() => d.now.start());
    act(() => FakeEngine.live!.say([{ text: "keep this", final: true }]));
    act(() => d.now.pause());
    act(() => d.now.stop());
    expect(d.read()).toBe("keep this");
    expect(d.now.active).toBe(false);
  });
});

/* "마이크 안 눌림" (founder, 2026-12-18, an iPhone). Safari has the engine and
   refuses it with `service-not-allowed` while Siri & Dictation is off, so the
   microphone answered every press with a line cut to "The mi…". A refused
   engine stops counting as one, so the page's microphones fall through to
   their recorders. A fresh copy of the module: the refusal is page state. */
describe("a refused engine", () => {
  it("stops being offered once the browser refuses it, so the microphone records instead", async () => {
    vi.resetModules();
    const fresh = await import("../src/lib/use-dictation");
    expect(fresh.dictationAvailable()).toBe(true);
    let latest!: ReturnType<typeof fresh.useDictation>;
    function Probe(): ReactNode { latest = fresh.useDictation(() => "", () => {}, "ko-KR"); return null; }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    mounted.push(root);
    act(() => root.render(createElement(Probe)));
    act(() => latest.start());
    act(() => FakeEngine.live!.onerror?.({ error: "service-not-allowed" }));
    expect(latest.error).toBe("dictation-denied");
    expect(fresh.dictationAvailable()).toBe(false);
  });

  it("is still offered after a failure that is not a refusal", async () => {
    vi.resetModules();
    const fresh = await import("../src/lib/use-dictation");
    let latest!: ReturnType<typeof fresh.useDictation>;
    function Probe(): ReactNode { latest = fresh.useDictation(() => "", () => {}, "en-US"); return null; }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    mounted.push(root);
    act(() => root.render(createElement(Probe)));
    act(() => latest.start());
    act(() => FakeEngine.live!.onerror?.({ error: "network" }));
    expect(fresh.dictationAvailable()).toBe(true);
  });
});

/* GEMINI 3.5 TRANSCRIBE PRIMARY PATH (2026-12-31): where MediaRecorder and
   getUserMedia exist, dictation records compact audio and sends it to
   /api/audio/transcribe so Korean, English, and mixed speech work automatically
   regardless of UI locale. */
/* KILL-SWITCH: when `liveRoad.on` is turned off explicitly, the browser's own
   SpeechRecognition (or fallback recorder) is used instead of `/api/audio/transcribe`. */
it("respects liveRoad.on = false by leaving the microphone to the browser's own engine", async () => {
  expect(liveRoad.on, "liveRoad should be enabled by default now that clips are durable").toBe(true);
  liveRoad.on = false;
  const getUserMedia = vi.fn();
  vi.stubGlobal("MediaRecorder", class { static isTypeSupported = () => true; });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  const d = dictate("Before.");
  await act(async () => { d.now.start(); });
  expect(FakeEngine.live?.started, "the browser's engine was not asked").toBe(true);
  act(() => FakeEngine.live!.say([{ text: "bacon at five", final: true }]));
  expect(d.read()).toBe("Before. bacon at five");
  await act(async () => { d.now.stop(); });
  expect(getUserMedia).not.toHaveBeenCalled(); expect(mockTranscribe).not.toHaveBeenCalled();
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  expect(dictationAvailable(), "the recorder would never be offered").toBe(false);
});

describe("Gemini 3.5 Transcribe microphone capture", () => {
  beforeEach(() => { liveRoad.on = true; });
  afterEach(() => { liveRoad.on = true; });
  class FakeRecorder {
    static isTypeSupported = (type: string) => type === "audio/webm;codecs=opus";
    static last: FakeRecorder | null = null;
    static payload = "korean-audio-bytes";
    state: "inactive" | "recording" = "inactive";
    mimeType: string;
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onerror: (() => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(_stream: MediaStream, options: { mimeType: string }) {
      this.mimeType = options.mimeType;
      FakeRecorder.last = this;
    }
    start() {
      this.state = "recording";
    }
    stop() {
      if (this.state === "inactive") return;
      this.state = "inactive";
      if (FakeRecorder.payload) {
        this.ondataavailable?.({ data: new Blob([FakeRecorder.payload], { type: this.mimeType }) });
      }
      this.onstop?.();
    }
  }

  function installAudioHardware(getUserMediaImpl?: () => Promise<MediaStream>) {
    const trackStop = vi.fn();
    FakeRecorder.last = null;
    FakeRecorder.payload = "korean-audio-bytes";
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia:
          getUserMediaImpl ??
          (async () =>
            ({
              getTracks: () => [Object.assign(new EventTarget(), { stop: trackStop })],
            }) as unknown as MediaStream),
      },
    });
    return { trackStop };
  }

  it("prefers Gemini audio capture over browser SpeechRecognition even when UI locale is en-US", async () => {
    const { trackStop } = installAudioHardware();
    mockTranscribe.mockResolvedValue("오늘 Google 방문에서 들은 이야기가 좋았다.");
    const d = dictate("Before.");
    await act(async () => {
      d.now.start();
      await Promise.resolve();
    });
    expect(FakeEngine.live, "browser SpeechRecognition was started instead of Gemini audio capture").toBeNull();
    expect(FakeRecorder.last?.state).toBe("recording");
    expect(d.now.listening).toBe(true);
    expect(d.now.hasAudio).toBe(true);
    expect(d.now.seconds).toBe(0);

    let ok = false;
    await act(async () => {
      ok = await d.now.finish();
    });
    expect(ok).toBe(true);
    expect(trackStop).toHaveBeenCalled();
    expect(mockTranscribe).toHaveBeenCalledOnce();
    expect(d.read()).toBe("Before. 오늘 Google 방문에서 들은 이야기가 좋았다.");
    expect(d.now.active).toBe(false);
    expect(d.now.error).toBe("");
  });

  it("transcribes on pause so words show immediately, appends on resume, and restores on discard", async () => {
    installAudioHardware();
    mockTranscribe
      .mockResolvedValueOnce("첫 번째 문장")
      .mockResolvedValueOnce("and second sentence");
    const d = dictate("Start.");
    await act(async () => {
      d.now.start();
      await Promise.resolve();
    });
    await act(async () => {
      d.now.pause();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(d.now.held).toBe(true);
    expect(d.now.listening).toBe(false);
    expect(d.read()).toBe("Start. 첫 번째 문장");

    await act(async () => {
      d.now.resume();
      await Promise.resolve();
    });
    expect(d.now.listening).toBe(true);
    await act(async () => {
      await d.now.finish();
    });
    expect(d.read()).toBe("Start. 첫 번째 문장 and second sentence");

    // Start fresh and discard restores what was in the note before opening
    await act(async () => {
      d.now.start();
      await Promise.resolve();
    });
    await act(async () => {
      d.now.discard();
    });
    expect(d.read()).toBe("Start. 첫 번째 문장 and second sentence");
    expect(d.now.active).toBe(false);
  });

  it("surfaces daily limit, empty speech, and denied microphone without falsely blaming SpeechRecognition", async () => {
    installAudioHardware();
    mockTranscribe.mockRejectedValueOnce(new ApiError({ status: 429, code: "audio_daily_limit", message: "limit" }));
    const limited = dictate();
    await act(async () => { limited.now.start(); await Promise.resolve(); });
    let ok = true;
    await act(async () => { ok = await limited.now.finish(); });
    expect(ok).toBe(false);
    expect(limited.now.error).toBe("dictation-limit");
    expect(limited.now.active).toBe(false);

    mockTranscribe.mockResolvedValueOnce("   ");
    const quiet = dictate();
    await act(async () => { quiet.now.start(); await Promise.resolve(); });
    await act(async () => { ok = await quiet.now.finish(); });
    expect(ok).toBe(false);
    expect(quiet.now.error).toBe("dictation-empty");

    installAudioHardware(async () => {
      throw new DOMException("Permission denied", "NotAllowedError");
    });
    const denied = dictate();
    await act(async () => { denied.now.start(); await Promise.resolve(); });
    expect(denied.now.error).toBe("dictation-denied");
    expect(denied.now.engineRefused).toBe(false);
    expect(denied.now.active).toBe(false);
  });

  it("aborts an in-flight transcription request on discard and drops late transcripts", async () => {
    installAudioHardware();
    let capturedSignal: AbortSignal | undefined;
    let resolveLate!: (text: string) => void;
    mockTranscribe.mockImplementation((_blob, _type, signal) => {
      capturedSignal = signal;
      return new Promise<string>((resolve) => { resolveLate = resolve; });
    });
    const d = dictate("Original");
    await act(async () => { d.now.start(); await Promise.resolve(); });
    await act(async () => { d.now.stop(); await Promise.resolve(); });
    expect(d.now.transcribing).toBe(true);
    expect(capturedSignal?.aborted).toBe(false);

    await act(async () => { d.now.discard(); });
    expect(capturedSignal?.aborted).toBe(true);
    expect(d.now.active).toBe(false);
    await act(async () => { resolveLate("늦게 도착한 문장"); await Promise.resolve(); });
    expect(d.read()).toBe("Original");
  });

  it("does not drop audio when finish() runs while pause() is still awaiting MediaRecorder onstop", async () => {
    let releaseStop!: () => void;
    class DeferredStopRecorder extends FakeRecorder {
      stop() {
        if (this.state === "inactive") return;
        this.state = "inactive";
        releaseStop = () => {
          this.ondataavailable?.({ data: new Blob(["delayed-stop-audio"], { type: this.mimeType }) });
          this.onstop?.();
        };
      }
    }
    const trackStop = vi.fn();
    vi.stubGlobal("MediaRecorder", DeferredStopRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () =>
          ({ getTracks: () => [Object.assign(new EventTarget(), { stop: trackStop })] }) as unknown as MediaStream,
      },
    });
    mockTranscribe.mockResolvedValue("중요한 강연 메모");

    const d = dictate();
    await act(async () => { d.now.start(); await Promise.resolve(); });
    // Pause initiates stop(), but MediaRecorder hasn't fired onstop yet.
    act(() => { d.now.pause(); });
    // User immediately taps Save (finish) during the async stopAndRead window.
    let finishPromise!: Promise<boolean>;
    act(() => { finishPromise = d.now.finish(); });
    await act(async () => {
      releaseStop();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(await finishPromise).toBe(true);
    expect(mockTranscribe).toHaveBeenCalledOnce();
    expect(d.read()).toBe("중요한 강연 메모");
    expect(d.now.active).toBe(false);
  });

  it("retains the recorded audio on transient network errors for 1-tap retry and handles visibilitychange & offline resume", async () => {
    const { trackStop } = installAudioHardware();
    mockTranscribe
      .mockRejectedValueOnce(new ApiError({ status: 0, message: "offline" }))
      .mockResolvedValueOnce("끊긴 와이파이에서도 살아남은 메모");

    const d = dictate();
    await act(async () => { d.now.start(); await Promise.resolve(); });

    // Backgrounding the app (screen lock / app switch) pauses & transcribes cleanly.
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
    });
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    expect(trackStop).toHaveBeenCalled();
    expect(d.now.error).toBe("dictation-failed");
    expect(d.now.canRetry).toBe(true);
    expect(d.now.active).toBe(true);
    expect(d.now.hasAudio).toBe(true);

    // 1-tap retry succeeds using the retained Blob without re-recording.
    await act(async () => {
      d.now.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(d.read()).toBe("끊긴 와이파이에서도 살아남은 메모");
    expect(d.now.canRetry).toBe(false);
    expect(d.now.held).toBe(true);

    // Offline resume records locally via MediaRecorder and keeps the audio safely
    // in IndexedDB instead of rejecting or falling back to a cloud-only engine.
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    await act(async () => {
      d.now.resume();
      await Promise.resolve();
    });
    expect(d.now.active).toBe(true);
    expect(d.now.listening).toBe(true);
    await act(async () => {
      d.now.stop();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(d.now.canRetry).toBe(true);
    expect(d.now.hasSavedClip).toBe(true);
    expect(d.now.error).toBe("dictation-failed");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("persists audio to IndexedDB before HTTP, survives Escape & reload, and clears only on transcript or explicit Discard", async () => {
    installAudioHardware();
    const scope = { accountId: "acc-1", profileId: "prof-1" };
    let resolvePending!: (value: string) => void;
    mockTranscribe.mockImplementationOnce(() => new Promise<string>((resolve) => { resolvePending = resolve; }));

    const first = dictate("", { scope, surface: "notepad" });
    await act(async () => { first.now.start(); await Promise.resolve(); });
    await act(async () => {
      first.now.stop();
      await new Promise((r) => setTimeout(r, 20));
    });
    // Already written to IndexedDB while HTTP is still in flight!
    expect(first.now.transcribing).toBe(true);
    expect(await loadDictationClips(scope, "notepad")).toHaveLength(1);

    // Pressing Escape mid-transcription exits ListeningView WITHOUT deleting the persisted clip.
    await act(async () => { first.now.stop(); });
    expect(first.now.active).toBe(false);
    expect(first.now.hasSavedClip).toBe(true);
    expect(await loadDictationClips(scope, "notepad")).toHaveLength(1);

    // Late resolution from the aborted request is dropped and does not touch the clip.
    await act(async () => { resolvePending("stale words"); await Promise.resolve(); });
    expect(first.read()).toBe("");
    first.unmount();

    // Simulated reload: a fresh hook on the same (scope, surface) recovers the waiting clip.
    mockTranscribe.mockResolvedValueOnce("새로고침 뒤에도 살아남은 메모");
    const second = dictate("", { scope, surface: "notepad" });
    await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
    expect(second.now.hasSavedClip).toBe(true);

    await act(async () => { second.now.retrySavedClip(); });
    await vi.waitFor(async () => { await act(async () => {}); expect(second.read()).toBe("새로고침 뒤에도 살아남은 메모"); });
    expect(second.now.hasSavedClip).toBe(false);
    await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
    expect(await loadDictationClips(scope, "notepad")).toHaveLength(0);
  });

  it("binds voice to the specific notepad draft, including a same-tap fresh start and late old result", async () => {
    installAudioHardware();
    const scope = { accountId: "bound-actor", profileId: "bound-profile" };
    let draftId = "old";
    const opts: DictationOptions = { scope, surface: "notepad", notepadDraft: { get id() { return draftId; }, currentId: () => draftId } };
    let resolveOld!: (value: string) => void;
    mockTranscribe.mockImplementationOnce(() => new Promise<string>(resolve => { resolveOld = resolve; }));
    const d = dictate("", opts);
    await act(async () => { d.now.start(); await Promise.resolve(); });
    await act(async () => { d.now.stop(); await new Promise(r => setTimeout(r, 20)); });
    expect(d.now.transcribing).toBe(true);
    expect(await loadDictationClips(scope, "notepad:old")).toHaveLength(1);
    // Home changes its synchronous draft ref and starts the microphone in
    // that same tap, before React's effect sees the new id.
    draftId = "new";
    await act(async () => { d.now.start(); await Promise.resolve(); });
    d.render();
    expect(d.now.listening).toBe(true);
    expect(d.now.hasSavedClip).toBe(false);
    await act(async () => { resolveOld("private old words"); await Promise.resolve(); });
    expect(d.read()).toBe("");
    mockTranscribe.mockResolvedValueOnce("new words");
    await act(async () => { await d.now.finish(); });
    expect(d.read()).toBe("new words");
    expect(await loadDictationClips(scope, "notepad:old")).toHaveLength(1);
    expect(await loadDictationClips(scope, "notepad:new")).toHaveLength(0);
    expect(d.now.hasSavedClip).toBe(false);
  });

  it("offers legacy audio only in its standalone recovery draft and leaves other drafts and chat alone", async () => {
    const scope = { accountId: "legacy-actor", profileId: "legacy-profile" };
    for (const [id, surface] of [["old", "notepad"], ["one", "notepad:one"], ["chat", "chat:one"]]) {
      await putDictationClip(scope, { id: id!, surface: surface!, blob: new Blob(["audio"], { type: "audio/webm" }), mimeType: "audio/webm", createdAt: Date.now() });
    }
    let draftId = "fresh";
    const d = dictate("", { scope, surface: "notepad", notepadDraft: { get id() { return draftId; }, currentId: () => draftId } });
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    expect(d.now.hasSavedClip).toBe(false);
    d.now.discardSavedClip();
    expect(await loadDictationClips(scope)).toHaveLength(3);
    draftId = "recovered-recording:old";
    d.render();
    expect(d.now.hasSavedClip).toBe(true);
    await act(async () => { d.now.discardSavedClip(); await new Promise(r => setTimeout(r, 20)); });
    expect((await loadDictationClips(scope)).map(clip => clip.id).sort()).toEqual(["chat", "one"]);
    draftId = "one";
    d.render();
    expect(d.now.hasSavedClip).toBe(true);
  });

  it("does not transcribe or attach a clip discarded in another tab after the recovery bar loaded", async () => {
    const scope = { accountId: "stale-actor", profileId: "stale-profile" };
    await putDictationClip(scope, { id:"stale", surface:"notepad:mine", blob:new Blob(["audio"], {type:"audio/webm"}), mimeType:"audio/webm", createdAt:Date.now() });
    const onKeepAudio = vi.fn(async () => true);
    const d = dictate("", {scope, surface:"notepad", notepadDraft:{id:"mine",currentId:()=>"mine"},onKeepAudio});
    await act(async () => { await new Promise(r=>setTimeout(r,20)); });
    expect(d.now.hasSavedClip).toBe(true);
    await removeDictationClip(scope, "stale", "notepad:mine");
    await act(async () => { expect(await d.now.keepAudio!()).toBe(false); });
    expect(onKeepAudio).not.toHaveBeenCalled();
    expect(d.now.hasSavedClip).toBe(false);
    await act(async () => { d.now.retrySavedClip(); await new Promise(r=>setTimeout(r,20)); });
    expect(mockTranscribe).not.toHaveBeenCalled();
    expect(d.read()).toBe("");
  });

  it("changing drafts during the durable ownership lookup retains the old recording", async () => {
    const scope = { accountId: "lookup-actor", profileId: "lookup-profile" };
    await putDictationClip(scope, { id:"lookup", surface:"notepad:old", blob:new Blob(["audio"], {type:"audio/webm"}), mimeType:"audio/webm", createdAt:Date.now() });
    let draftId="old";
    const d = dictate("", {scope,surface:"notepad",notepadDraft:{get id(){return draftId;},currentId:()=>draftId}});
    await act(async () => { await new Promise(r=>setTimeout(r,20)); });
    expect(d.now.hasSavedClip).toBe(true);
    act(() => { d.now.retrySavedClip(); draftId="new"; });
    d.render();
    await act(async () => { await new Promise(r=>setTimeout(r,20)); });
    expect(mockTranscribe).not.toHaveBeenCalled();
    expect(d.now.hasSavedClip).toBe(false);
    expect((await loadDictationClips(scope)).map(c=>c.surface)).toEqual(["notepad:old"]);
  });

  it("hands refused recordings (daily limit / 503) to onKeepAudio on notes and retains them in IndexedDB on chat", async () => {
    installAudioHardware();
    const scope = { accountId: "acc-2", profileId: "prof-2" };
    const keptFiles: File[] = [];

    // Surface with onKeepAudio (note): daily limit attaches the audio file and clears dictation store.
    mockTranscribe.mockRejectedValueOnce(new ApiError({ status: 429, code: "audio_daily_limit", message: "limit" }));
    const note = dictate("", {
      scope,
      surface: "notepad",
      onKeepAudio: async (file) => { keptFiles.push(file); return true; },
    });
    await act(async () => { note.now.start(); await Promise.resolve(); });
    await act(async () => { await note.now.finish(); });
    expect(keptFiles).toHaveLength(1);
    expect(keptFiles[0]!.name).toBe("Recording.webm");
    expect(keptFiles[0]!.type).toContain("audio/webm");
    expect(note.now.keptAsAudio).toBe(true);
    expect(note.now.error).toBe("dictation-limit");
    expect(note.now.hasSavedClip).toBe(false);
    await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
    expect(await loadDictationClips(scope, "notepad")).toHaveLength(0);

    // Surface without onKeepAudio (chat): daily limit keeps the audio durably in IndexedDB for later retry/discard.
    mockTranscribe.mockRejectedValueOnce(new ApiError({ status: 429, code: "audio_daily_limit", message: "limit" }));
    const chat = dictate("", { scope, surface: "chat:c-1" });
    await act(async () => { chat.now.start(); await Promise.resolve(); });
    await act(async () => { await chat.now.finish(); });
    expect(chat.now.active).toBe(false);
    expect(chat.now.hasSavedClip).toBe(true);
    expect(await loadDictationClips(scope, "chat:c-1")).toHaveLength(1);

    // Explicit discardSavedClip clears IndexedDB.
    await act(async () => { chat.now.discardSavedClip(); });
    expect(chat.now.hasSavedClip).toBe(false);
    await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
    expect(await loadDictationClips(scope, "chat:c-1")).toHaveLength(0);
  });

  it("persists an active recording on unmount so closing or switching surfaces mid-speech never loses audio, and guards double-tap keepAudio", async () => {
    installAudioHardware();
    const scope = { accountId: "acc-3", profileId: "prof-3" };
    const first = dictate("", { scope, surface: "note:n-1" });
    await act(async () => { first.now.start(); await Promise.resolve(); });
    expect(first.now.listening).toBe(true);

    // Unmount while recording is live — onstop persists the chunks to IndexedDB!
    first.unmount();
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(await loadDictationClips(scope, "note:n-1")).toHaveLength(1);

    // Reopen the note and double-tap Keep recording — handoff runs exactly once.
    let resolveKeep!: () => void;
    const onKeepAudio = vi.fn(() => new Promise<boolean>((resolve) => { resolveKeep = () => resolve(true); }));
    const second = dictate("", { scope, surface: "note:n-1", onKeepAudio });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(second.now.hasSavedClip).toBe(true);

    let p1!: Promise<boolean>, p2!: Promise<boolean>;
    act(() => {
      p1 = second.now.keepAudio!();
      p2 = second.now.keepAudio!();
    });
    await vi.waitFor(() => expect(onKeepAudio).toHaveBeenCalledOnce());
    await act(async () => {
      resolveKeep();
      await Promise.all([p1, p2]);
    });
    expect(onKeepAudio).toHaveBeenCalledTimes(1);
    expect(second.now.hasSavedClip).toBe(false);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(await loadDictationClips(scope, "note:n-1")).toHaveLength(0);
  });

  it("starts audio/mp4 MediaRecorder without a timeslice and ticks meter subscribers without re-rendering host", async () => {
    vi.useFakeTimers();
    const startCalls: unknown[][] = [];
    class Mp4Recorder extends FakeRecorder {
      static isTypeSupported = (type: string) => type === "audio/mp4";
      start(...args: unknown[]) {
        startCalls.push(args);
        super.start();
      }
    }
    vi.stubGlobal("MediaRecorder", Mp4Recorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () =>
          ({ getTracks: () => [Object.assign(new EventTarget(), { stop: vi.fn() })] }) as unknown as MediaStream,
      },
    });

    let renders = 0;
    let latest!: ReturnType<typeof useDictation>;
    function Probe(): ReactNode {
      renders += 1;
      latest = useDictation(() => "", () => {}, "ko-KR");
      return null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    mounted.push(root);
    act(() => root.render(createElement(Probe)));

    await act(async () => { latest.start(); await Promise.resolve(); });
    expect(startCalls).toEqual([[]]); // No 1000ms timeslice for audio/mp4!

    const meterEvents: number[] = [];
    const unsubscribe = latest.subscribeMeter(() => {
      const s = latest.getMeterSnapshot().seconds;
      if (s !== null) meterEvents.push(s);
    });
    const rendersAfterStart = renders;
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(meterEvents).toEqual([1, 2, 3]);
    expect(renders, "clock ticks re-rendered the host component").toBe(rendersAfterStart);
    unsubscribe();
    vi.useRealTimers();
  });
});
