#!/usr/bin/env python3
"""What the first screen says, and the letters it says it in.

    pip install fonttools brotli && python3 packages/web/scripts/cut-hello.py

Run by hand when a sentence of the hello changes; `test/first-hello.test.tsx`
fails until it has been. It copies the sentences named in KEYS out of the two
catalogues into `messages/hello.json`, cuts their letters out of Pretendard
Variable into `src/fonts/first-face.woff2`, and those of the page its press opens
into `next-face.woff2`, and writes each `unicode-range` in
`src/styles/first-face.css`. The outlines, the weights and the metrics are Pretendard's own. Its licence keeps the name for the whole font, so
the cut ones name themselves otherwise inside (OFL 1.1).
"""
import json, re, subprocess, tempfile
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

web = Path(__file__).resolve().parent.parent
KEYS = ["companionLightUp", "loading", "notReached", "onboardingBegin", "onboardingHello", "onboardingNext", "onboardingPeopleTitle", "onboardingPileLight", "onboardingPileLine", "onboardingPilePlace", "onboardingPileRead", "onboardingPileTitle", "onboardingPileWalk", "onboardingReadBody", "onboardingReadTitle", "onboardingSignInLine", "onboardingSkip", "onboardingStart", "onboardingTapBody", "onboardingTapScreenshot", "onboardingTapThought", "onboardingTapTitle", "onboardingTapVoice", "profileLanguageLabel", "worldRetry"]
messages = web / "src/lib/i18n/messages"
hello = {one: {key: words[key] for key in KEYS} for one in ("en-US", "ko-KR") for words in [json.loads((messages / f"{one}.json").read_text("utf8"))]}
(messages / "hello.json").write_text(json.dumps(hello, ensure_ascii=False, indent=2) + "\n", "utf8")
# Only heard, by a screen reader, or only said when the app cannot be had: these letters come later or never.
# And the three steps after the first one: their letters come with those of the page after them.
STEPS = ["onboardingNext", "onboardingPeopleTitle", "onboardingReadBody", "onboardingReadTitle", "onboardingSkip", "onboardingStart", "onboardingTapBody", "onboardingTapScreenshot", "onboardingTapThought", "onboardingTapTitle", "onboardingTapVoice"]
NOT_YET = {"companionLightUp", "loading", "profileLanguageLabel", "notReached", "worldRetry", *STEPS}
said = "".join(line for words in hello.values() for key, line in words.items() if key not in NOT_YET)
# The page its press opens, as it first stands: on the web, and inside another app.
# And what the hello says when that page cannot be had, which most who meet it never read.
NEXT = [*STEPS, "notReached", "worldRetry", "onboardingRememberAsk", "onboardingRememberNote", "onboardingRememberEmail", "loginGoogleContinue", "loginAppleContinue", "loginEmail", "loginPassword", "entryUseEmail", "entryFewerOptions", "legalTermsLink", "legalPrivacyLink", "inAppWhy", "inAppOpen", "inAppCopy", "inAppMenu", "inAppStay"]
then = "".join(words[key] for one in ("en-US", "ko-KR") for words in [json.loads((messages / f"{one}.json").read_text("utf8"))] for key in NEXT)

whole = web / "node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2"
sheet = web / "src/styles/first-face.css"


# What the hello is said in, light to heavy: the thinner half of the font is a third of its bytes, and
# nothing on that screen is thin. The page after it keeps the whole range.
HELLO_WEIGHTS = (400, 500)
# The licence asks for its own lines to stay with the letters; the rest names weights in a menu nobody opens.
SAID_INSIDE = {0, 1, 2, 4, 6, 13, 14}


def cut(name: str, inside: str, letters: list[str], weights: tuple[int, int] | None = None) -> None:
    out = web / f"src/fonts/{name}.woff2"
    with tempfile.NamedTemporaryFile(suffix=".ttf") as made:
        subprocess.run(["pyftsubset", str(whole), "--text=" + "".join(letters), f"--output-file={made.name}"], check=True)
        font = TTFont(made.name, recalcTimestamp=False)  # the same letters, the same file
        for record in list(font["name"].names):
            if record.nameID in (1, 3, 4, 6, 16, 25):
                record.string = inside.replace(" ", "") if record.nameID in (6, 25) else inside
        if weights:
            font = instancer.instantiateVariableFont(font, {"wght": weights})
            font["fvar"].instances = []
            if "STAT" in font:
                del font["STAT"]
            font["name"].names = [record for record in font["name"].names if record.nameID in SAID_INSIDE | {axis.axisNameID for axis in font["fvar"].axes}]
        font.flavor = "woff2"
        font.save(out)
    ranges = ", ".join(f"U+{ord(c):X}" for c in letters)
    css = sheet.read_text("utf8")
    sheet.write_text(re.sub(rf"(/{name}\.woff2[^}}]*unicode-range: )[^;]+;", rf"\g<1>{ranges};", css), "utf8")
    print(name, len(letters), "letters,", out.stat().st_size, "bytes")


first = sorted({c for c in said + "English한국어·" if c >= " "})
cut("first-face", "WAKA First", first, HELLO_WEIGHTS)
cut("next-face", "WAKA Next", sorted({c for c in then if c >= " "} - set(first)))
