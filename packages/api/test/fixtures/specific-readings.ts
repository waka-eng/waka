/**
 * SPECIFIC OR SILENT: the fixture set (insight goal, phase 2).
 *
 * Twenty readings a person would recognise themselves in, and twenty
 * horoscopes that would be true of anyone who saved anything. Each rests on
 * the saves it would be written from. A good reading reuses a concrete word
 * or name from those saves, and most of them hold a tension. A horoscope
 * names a trait or a value and nothing particular from the saves.
 *
 * `deterministic` on a horoscope records what the cheap pre-check can see:
 * 'caught' when the reading reuses no concrete word from its saves, 'slips'
 * when it echoes one ("work", "friends", "home", "엄마") while saying nothing
 * particular. The slips are the model reviewer's job (`specific` verdict).
 */
export interface SpecificReadingFixture {
  id: string;
  locale: 'en-US' | 'ko-KR';
  saves: string[];
  reading: string;
}

export interface HoroscopeFixture extends SpecificReadingFixture {
  deterministic: 'caught' | 'slips';
}

export const goodReadings: SpecificReadingFixture[] = [
  { id: 'agency-lease', locale: 'en-US',
    saves: ['Left my job at the agency today. Terrifying and right.', 'Signed a two year lease on the Oakland apartment.'],
    reading: 'You quit the agency to be free, then signed a two year lease. You chose freedom and roots in the same week.' },
  { id: 'kimchi-pot', locale: 'en-US',
    saves: ["My grandmother's kimchi recipe, written on the back of a receipt.", "Bought a cast iron pot I can't afford."],
    reading: "Your grandmother's kimchi on a receipt, and a pot you can't afford. Cooking is how you keep her close." },
  { id: 'lisbon-knee', locale: 'en-US',
    saves: ['Running the Lisbon half marathon in March.', 'Knee is acting up again, physio says rest.'],
    reading: 'Lisbon in March and a physio telling you to rest. You are training against your own knee.' },
  { id: 'tokyo-camera', locale: 'en-US',
    saves: ['Wim Wenders: the camera should wait.', 'I deleted 400 photos from Tokyo and kept 6.'],
    reading: 'You kept 6 of 400 Tokyo photos and saved a director saying the camera should wait. You trust what survives patience.' },
  { id: 'daegu-sister', locale: 'en-US',
    saves: ['Maybe I should move back to Daegu.', 'Seoul rent went up again.', "My sister's baby is due in May."],
    reading: "Seoul rent keeps rising while your sister's baby comes in May. Daegu looks less like going back and more like going toward someone." },
  { id: 'error-messages', locale: 'en-US',
    saves: ['Nobody reads the docs. Write the error message instead.', 'Rewrote our onboarding email for the third time.'],
    reading: "You put the words where people actually trip: the error message, the onboarding email. You don't trust docs to be read." },
  { id: 'cello-34', locale: 'en-US',
    saves: ['Started learning cello at 34.', 'Practice is boring, the bow keeps squeaking.'],
    reading: 'At 34 you picked up the cello knowing the squeaking bow would be the whole first year.' },
  { id: 'basecamp-friday', locale: 'en-US',
    saves: ['Our team ships every Friday and nobody rests.', "Read about Basecamp's six week cycles."],
    reading: "You save Basecamp's six week cycles from inside a team that ships every Friday. You want a slower clock than the one you work on." },
  { id: 'dad-forgive', locale: 'en-US',
    saves: ['Dad finally called after two years.', "I don't know if I want to forgive, or just stop being angry."],
    reading: 'Your dad called after two years, and you are pulling apart forgiving him from no longer being angry. To you those are not the same.' },
  { id: 'bike-cheating', locale: 'en-US',
    saves: ['Bike to work, 40 minutes each way.', 'Looking at e-bikes but it feels like cheating.'],
    reading: 'You ride 40 minutes each way and call the e-bike cheating. The effort is part of the point for you.' },
  { id: 'bakery-lunch', locale: 'en-US',
    saves: ['The bakery on 5th closes at 2pm, the owner says she likes her afternoons.', 'I scheduled meetings through lunch again.'],
    reading: 'You saved a baker who closes at 2pm to keep her afternoons, in a week you booked meetings through lunch.' },
  { id: 'retreat-screen', locale: 'en-US',
    saves: ['Vipassana retreat in October, 10 days, no phone.', 'Screen time: 6 hours 41 minutes.'],
    reading: 'Ten silent days in October set against 6 hours 41 minutes of screen time. You are planning your own off switch.' },
  { id: 'zine-comic', locale: 'en-US',
    saves: ['Zine fair at the library Saturday.', "Printed 30 copies of my comic and I'm scared to sell them."],
    reading: 'Thirty copies of your comic and a zine fair on Saturday. Making it was easy for you. Handing it over is the hard part.' },
  { id: 'clinic-paper', locale: 'en-US',
    saves: ['Figma file for the clinic app, version 14.', 'Talked to a nurse who uses paper because the app is slow.'],
    reading: 'Version 14 of the clinic app, and the nurse still reaches for paper. You are designing against a pen that already works.' },
  { id: 'oliver-newsletters', locale: 'en-US',
    saves: ['Trying to read one poem a day. Today: Mary Oliver.', 'Unsubscribed from 12 newsletters.'],
    reading: 'You cut 12 newsletters and kept Mary Oliver. You are making room by taking things away.' },
  { id: 'jeju-company', locale: 'ko-KR',
    saves: ['제주 한 달 살기 신청했다.', '회사에는 아직 말 못 했다.'],
    reading: '제주 한 달 살기는 신청했는데 회사에는 아직 말을 못 했어요. 떠나는 것보다 말하는 게 더 어려운가 봐요.' },
  { id: 'doenjang-berlin', locale: 'ko-KR',
    saves: ['엄마가 보내준 된장 다 먹었다.', '베를린에서 된장 파는 곳 찾음.'],
    reading: '엄마가 보내준 된장이 떨어지자 베를린에서 파는 곳부터 찾았네요. 집의 맛을 멀리서도 이어가려고 해요.' },
  { id: 'guitar-fchord', locale: 'ko-KR',
    saves: ['기타 레슨 3개월째, 아직 F코드 안 됨.', '퇴근 후 30분은 무조건 연습.'],
    reading: '퇴근 후 30분은 꼭 지키는데 F코드는 3개월째 그대로예요. 안 되는 걸 매일 붙잡는 쪽을 골랐어요.' },
  { id: 'savings-brother', locale: 'ko-KR',
    saves: ['동생이 창업한다고 돈 빌려달래.', '적금 만기가 다음 달.'],
    reading: '적금 만기 바로 앞에서 동생의 창업 얘기를 들었어요. 모은 돈과 동생 사이에서 고민하고 있네요.' },
  { id: 'ottolenghi-hands', locale: 'ko-KR',
    saves: ['Ottolenghi 레시피로 저녁 초대 준비.', '친구들 앞에서 요리하면 손이 떨린다.'],
    reading: 'Ottolenghi 레시피로 친구들을 부르면서도 그 앞에서 요리할 땐 손이 떨려요. 대접하고 싶은 마음과 긴장이 같이 있어요.' },
];

export const horoscopeReadings: HoroscopeFixture[] = [
  { id: 'h-change-growth', locale: 'en-US', deterministic: 'caught',
    saves: ['Left my job at the agency today.', 'Signed a lease in Oakland.'],
    reading: 'You are going through a period of change and growth.' },
  { id: 'h-listen-body', locale: 'en-US', deterministic: 'caught',
    saves: ['Running the Lisbon half marathon in March.', 'Knee is acting up again, physio says rest.'],
    reading: 'You are learning to listen to your body.' },
  { id: 'h-balance', locale: 'en-US', deterministic: 'caught',
    saves: ['The bakery on 5th closes at 2pm.', 'I scheduled meetings through lunch again.'],
    reading: 'You value balance in your life.' },
  { id: 'h-everyday-beauty', locale: 'en-US', deterministic: 'caught',
    saves: ['Wim Wenders: the camera should wait.', 'I deleted 400 photos from Tokyo and kept 6.'],
    reading: 'You are drawn to beauty in everyday moments.' },
  { id: 'h-never-too-late', locale: 'en-US', deterministic: 'slips',
    saves: ['Started learning cello at 34.', 'Practice is boring, the bow keeps squeaking.'],
    reading: "You believe it's never too late to learn something new." },
  { id: 'h-family-emotions', locale: 'en-US', deterministic: 'caught',
    saves: ['Dad finally called after two years.', "I don't know if I want to forgive him."],
    reading: 'You are working through complicated emotions about family.' },
  { id: 'h-care-people', locale: 'en-US', deterministic: 'caught',
    saves: ['Nobody reads the docs. Write the error message instead.', 'Rewrote our onboarding email for the third time.'],
    reading: 'You care deeply about the people you build for.' },
  { id: 'h-meaning-depth', locale: 'en-US', deterministic: 'caught',
    saves: ['Trying to read one poem a day. Today: Mary Oliver.', 'Unsubscribed from 12 newsletters.'],
    reading: 'You are searching for meaning and depth.' },
  { id: 'h-thoughtful', locale: 'en-US', deterministic: 'caught',
    saves: ['Our team ships every Friday and nobody rests.', "Read about Basecamp's six week cycles."],
    reading: 'You are thoughtful and intentional.' },
  { id: 'h-meaningful-work', locale: 'en-US', deterministic: 'slips',
    saves: ['Meaningful work is the only kind worth doing.', 'Applied to a nonprofit role.'],
    reading: 'You want your work to feel meaningful.' },
  { id: 'h-self-reflection', locale: 'en-US', deterministic: 'caught',
    saves: ['Morning pages, day 12.', 'Journaling before coffee changes my whole day.'],
    reading: 'You are someone who values self reflection.' },
  { id: 'h-connections', locale: 'en-US', deterministic: 'slips',
    saves: ['Called three old friends this week.', 'Loneliness is a public health issue.'],
    reading: 'You value meaningful connections with friends.' },
  { id: 'h-wellbeing', locale: 'en-US', deterministic: 'caught',
    saves: ['Bike to work, 40 minutes each way.', 'Looking at e-bikes but it feels like cheating.'],
    reading: 'You are committed to your health and wellbeing.' },
  { id: 'h-nourishing-home', locale: 'en-US', deterministic: 'slips',
    saves: ['Bought a plant for the first time.', 'Trying to cook more at home.'],
    reading: 'You are creating a home that nourishes you.' },
  { id: 'h-creative-soul', locale: 'en-US', deterministic: 'caught',
    saves: ['Zine fair at the library Saturday.', "Printed 30 copies of my comic and I'm scared to sell them."],
    reading: 'You are a creative soul with a lot to share.' },
  { id: 'h-ko-change', locale: 'ko-KR', deterministic: 'caught',
    saves: ['제주 한 달 살기 신청했다.', '회사에는 아직 말 못 했다.'],
    reading: '새로운 변화를 원하고 있어요.' },
  { id: 'h-ko-family', locale: 'ko-KR', deterministic: 'caught',
    saves: ['엄마가 보내준 된장 다 먹었다.', '베를린에서 된장 파는 곳 찾음.'],
    reading: '가족을 소중하게 생각하는 사람이에요.' },
  { id: 'h-ko-steady', locale: 'ko-KR', deterministic: 'caught',
    saves: ['기타 레슨 3개월째, 아직 F코드 안 됨.', '퇴근 후 30분은 무조건 연습.'],
    reading: '꾸준함의 가치를 알고 있어요.' },
  { id: 'h-ko-mom', locale: 'ko-KR', deterministic: 'slips',
    saves: ['엄마랑 통화하면 늘 싸운다.', '엄마 생일 선물 고민 중.'],
    reading: '엄마와의 관계를 소중히 여기고 있어요.' },
  { id: 'h-ko-together', locale: 'ko-KR', deterministic: 'caught',
    saves: ['Ottolenghi 레시피로 저녁 초대 준비.', '친구들 앞에서 요리하면 손이 떨린다.'],
    reading: '함께하는 시간을 즐기는 사람이에요.' },
];
