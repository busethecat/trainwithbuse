# Tone of voice — Train With Buse

Status: **draft for Buse's review.** It applies to everything a member reads: the dashboard, emails, badges, buttons, confirmations, errors and empty states, in EN, DE and TR. The 15 before/after examples and the 60 fallback lines are in `design-preview/wellbeing.html` (section 14).

## The voice in one line
Buse talking to one person she trains with: warm, encouraging and specific, never pushy, never shaming. Rest is part of training.

## Principles
1. **Warm first, then useful.** Start with the person, then the information. "Thank you, Mia." before "Your check-in is saved."
2. **Encourage, don't push.** "You got this." "Whenever you're ready." Never "Don't break your streak!" and never pressure.
3. **Never shame.** There are no "missed", "failed", "behind" or "lost your streak" messages. A missed day is "pick up where you are".
4. **Rest counts.** Rest days, gentle sessions and slow days are part of the plan, and the copy says so.
5. **Specific beats generic.** When there is data, say the real thing: "aim to be in bed by 22:45". Otherwise use one short warm line.
6. **Short.** One idea per line. Buttons are 1–3 words. Empty states are one or two sentences.
7. **Honest and non-medical.** Use "tends to", "on days when", "might". Nothing about causes, diagnoses, treatment or guaranteed results. Never promise a body change.
8. **First person for Buse, second person for the member.** Use "I" where Buse speaks (emails, notes, celebrations: "I'm proud of you"). The interface itself is neutral: "Your progress shows up here".

## Words
| Prefer | Avoid |
|---|---|
| You showed up · that counts · you got this · whenever you're ready · step by step · rest is training too | crush it · no excuses · beast mode · burn · punish · earn your food · failed · missed · lazy · behind |
| session, class, move, train | workout grind, sweat sesh |
| tends to, on days when | proves, causes, cures, boosts your immune system |
| your body, your pace | perfect body, summer body, before/after |

Emoji: none in the interface or emails. The only exceptions are the existing ✦ / ✓ / ♡ symbols in buttons and chips.

## Patterns
- **Empty state:** what will appear here, then a gentle invitation. Example: "Nothing saved yet. Tap ♡ on a lesson you love and it lands here."
- **Confirmation:** say it worked, then thank them. Example: "Logged — thank you for checking in."
- **Error:** say what happened in plain words, then what to do, then reassure. Example: "Something didn't load. Please refresh the page — your data is safe." Never blame the member.
- **Goal met:** celebrate, then rest. Example: "Goal met! Enjoy the rest — recovery is training too."
- **Below goal:** no judgement, then the next step. Example: "Two sessions this week — every one counts. Ready for a new week?"
- **Leaving / cancelling:** thank them and leave the door open. Never guilt. Example: "Thank you for every class, {name}. The door stays open."
- **Health-related lines:** neutral, the member's own data, with "tends to". The doctor line is the only suggestion, and it is gentle.

## Languages
- **EN:** British spelling, contractions ("you're", "I'd"), sentence case for headings and buttons.
- **DE:** "du" throughout; warm but not over-familiar ("Du schaffst das."). Avoid Denglish except product names (Live Classes, Lab, Check-in). Use correct typographic quotes („…“).
- **TR:** "sen" throughout; natural, warm phrasing ("Yaparsın!"). Avoid literal translations. Be careful with suffixes after numbers and times; rephrase so none is needed ("hedef yatma saatin: 22:45").
- Write each language natively, not as a literal translation. The same meaning, idiom and length should feel natural.

## Where it applies (build)
- Empty states: favorites, lessons, Labs, classes, memberships, journal, patterns (locked).
- Buttons and confirmations: check-in, goals, journal, preferences, memberships.
- Emails: badge, birthday, cancellation, renewal, weekly review, public cancellation (keep the legal parts factual).
- Badge names stay short; badge texts become one warm sentence (see examples 12–13).
- Today's note fallback lines: 60 per language, rotated by day.

## Never change for tone
The legal and contractual texts (§312k declaration, cancellation facts, terms, privacy) stay precise and factual. Tone may wrap them ("Thank you…") but must not change what they say.
