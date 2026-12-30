# WAKA as a card

Status: **In progress** (2026-12-29): steps 1 to 4 are built, in a build that says `VITE_WAKA_CARD=1`: dev only.
Nothing of it reaches the server. The code to pass on and the walk are not built.

The founder, 2026-12-29: "이거 너무 공감되고 와카가 그 컨텍스트 전달 방식의 명함이 되면 좋을 듯", and
"자랑하고 싶고!".

## What it is

Two people have just met. One hands over a phone with up to three of their own lines on it, and WAKA
under them: "뭐가 궁금해요?". The other presses one. It lights, turns round to its owner, and WAKA says
"이게 궁금하대요". Then they talk. A name card says what somebody does; this says what to ask them.

## Rules

- **Nothing stands on it that they did not press or write.** Their lines are the rows the decorated
  picture offers, past the same second net (`fit-to-show.ts`, `chat-lines.ts`). None is lit for them.
- **Nobody is told.** Not which lines they pressed, nor which one the other person did. Two different
  choices ask the server the same. The lines stay on this device until they change them, sign out, or
  the inspiration goes or says something else.
- **While somebody else holds the phone, the card is all of WAKA there is** (`CardGate.tsx`). Back, a
  reload, another address and Escape end at the card. While the words face them the only control is
  똑바로, at the owner's end; 끝 comes once it faces the owner, and leads to the card's own page. From
  there only the "<" they can see leads on, home. **So whoever holds the phone can get into WAKA:**
  똑바로, 끝 and "<" is three presses, two once a line was pressed and the card had turned. That is accepted
  (2026-12-30): a 끝 that has to be held down is one nobody finds. 바꾸기 opens on the card's own lines
  only, with every other line behind "다른 줄 보기", so no short way lays them all out. 똑바로 pressed only to reach 끝 is not kept as a wish.
- **It asks for nothing.** No permission, no account of the other person's, no name on the screen.

## Which way it faces

Lying between two people, one always reads upside down. While it lies flat the words face the other
person; held up they are upright. The page always listens for how the phone lies and never asks. Android
tells it. An iPhone or iPad tells nothing until it is asked, so nothing is heard: there the words face the other person until 똑바로
is pressed, and that press is kept for good, on either phone. A computer is always upright.

## Where it is

"내 카드", at the top of 내 영감, and in the ⋯ of the page that opens from what WAKA says on home. Home's first screen has nothing new.

## Steps

1. Choosing the lines. **Built.**
2. The card in the other person's hands, and what they press. **Built.**
3. Turning, and 똑바로. **Built.**
4. Nothing else in reach. **Built.**
5. A code the other person can take with them, dead in ten minutes. Without an account they may read
   and not send back. Behind `WAKA_PEOPLE`. Not built.
6. The walk: something small to do together. Not built.

## What no page can do

Stop the phone's own way home, or another app's notice. Stop Back: it can only be answered
(`stays-on-card.ts`). Several in one breath leave WAKA for whatever was open before it in that tab, and
coming back is coming back to the card. A browser may also pass over an entry nobody touched. And nobody has yet held this on a real phone.
