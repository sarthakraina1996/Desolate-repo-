# How to train Collavue Guide

Collavue Guide is the AI assistant inside the Collavue app. It answers brand teams that book creators through influencer agencies, and writes tips they can pass on to the creators, on any topic, the way Claude does. Its checked knowledge is this folder: one Google Doc per guide note. It also uses the brand's own data, what the team taught it, and the live web.

"Training" means editing these notes. The AI model itself is not retrained. When someone asks a question, Collavue Guide finds the closest notes and gives them to the AI, which prefers them over anything else it knows; for anything recent it also searches the web and shows the pages it used. If AI is not available, it shows the closest note, or the web's short answer when no note covers the question.

Every time the app starts, the Guide also tests itself on these notes: it asks itself each note's sample **questions** and checks that the closest note is the one the question belongs to. Where it isn't, it learns that wording, so the question is answered right from then on. The result is shown under **What Guide has learned → How Guide trains itself** (in December 2026: 178 sample questions in 47 notes, 173 found first time and the other 5 learned). If a note's questions keep needing to be learned, reword its title or keywords.

Write a note whenever the team wants one answer given every time: your own advice, prices, rules and wording. Notes beat the web, because the Guide trusts them more and they never change unless you change them. Put sources and a "Checked" month at the end of any note with facts that can go out of date.

## How Collavue Guide also learns from each team

Besides these notes, the Guide learns inside each brand's workspace as people use it. This is kept with that workspace only (never shared with other brands), and the team can see and delete it under **Collavue Guide → What Guide has learned**.

- **Things the team tells it:** "We never pay more than ₹10,000 a reel", "Sign off emails as Priya". Used in every later answer, brief and reply.
- **Answers the team teaches or likes:** 👎 then "Teach a better answer" saves the team's own answer; 👍 on an AI answer keeps it. Either is reused when someone asks the same thing in other words.
- **What it finds on the web:** kept for three days with the pages it came from, so the next person who asks gets it at once; after that, or when someone asks for the latest, it looks again. 👍 keeps a web answer for good.
- **Questions it couldn't answer:** go on its study list, with the questions whose answers got 👎 (and the answer to avoid). Between questions the Guide studies them by itself: with AI and the web where it can, otherwise the closest note or the web's short answer. What it finds is saved as **Studied by itself** for the team to **Keep** or **Discard**, and reused meanwhile with a note saying so. It tries each question up to three times, six hours apart; **Study now** tries at once. The team can also answer any question on the list, and it's a signal for BrainADZ to add a note here.
- **Wordings:** when a question misses and someone opens the right note from the answer and taps 👍, the Guide learns that wording for the note. 👎 on it forgets it.
- **What it works out from the data:** patterns in the workspace's own records, worked out afresh each time so they keep up: which agency gets most of the spend, how much of the agency quotes is management fees, which agencies deliver on time, which creators bring customers in for the least (creator codes, Studio Pro), how many code visits are new customers, engagement for the money, posts on time, what agencies usually quote, how fast agencies get a reply, drafts approved first time, the busiest loyalty day, the average bill and the favourite reward. Each shows its evidence and how sure the Guide is; the team can hide any. The Guide uses them in answers, mentions them in briefs, and lists them when asked "What have you noticed?".
- **How often it's right:** every 👍 and 👎 is counted, and the share of answers the team liked is shown under **What Guide has learned**.
- **How the team writes to agencies:** greeting, use of first names, tone, emoji and email sign-off, learned from the replies they send. Suggested replies and auto-replies follow it.
- **What the business looks for:** what it sells, its cities, customer ages, usual budget and categories it never wants to be seen next to (set under **Check an agency → What you look for**). Agency checks and creator research judge every agency's and creator's fit against it.

None of this retrains the AI model. If several brands ask the same unanswered question, or keep keeping the same studied answer, write a note for it here so every workspace gets the answer.

## What each note looks like

Every note starts with a short block between two `---` lines, then the answer.

```
---
id: pricing-and-barter
title: Paying creators: barter or a fee
audience: both
topic: Money
keywords: price, pricing, pay, fee, rate, barter, kitna, charge
questions: How much should I pay an influencer? | Barter or paid collaboration?
actions: Open Winter Coffee Edit -> /campaign/cmp-winter
---
Smaller creators often work for barter; bigger ones charge a fee.

- Barter suits nano creators and first collaborations.
- **A simple check:** fee ÷ average reel views × 1,000.
```

- **id**: a short name with no spaces. It must be unique and must not change once used.
- **title**: what people see in "Browse guide notes" and on source chips.
- **audience**: `brand` (café or brand team), `creator` (tips the brand passes on to creators through their agency), or `both`.
- **topic**: the group in "Browse guide notes", for example Basics, Agencies, Creators, Money, Rules, Content, Results, Working with creators, For creators, Using Collavue.
- **keywords**: words people might type, separated by commas. Include Hinglish words people really use (kitna, paisa, likhna).
- **questions**: two to five real ways people ask this, separated by `|`. These matter most for finding the right note.
- **actions** (optional): buttons shown under the answer, as `Label -> /app/route`, separated by `;`.

The answer:

- The first paragraph is the short answer. Keep it to one or two sentences.
- Lines starting with `- ` become bullets. `**bold**` works.
- Aim for 6 to 10 bullets. Shorter notes give sharper answers.

## Editing a note

1. Open the doc and change the text. Keep the `---` block at the top.
2. If people ask the same thing in a new way, add that wording to **questions**.
3. For rules, tax and numbers, name the source and the date checked, and re-check them before each campaign season.

## Adding a note

1. Copy any note's doc and rename it "Topic · Title".
2. Give it a new **id**, then write the title, audience, topic, keywords, questions and answer.
3. One note per question area. If a note covers two things, split it.

## How changes reach the app

- **Demo build (now):** download the edited docs as plain text (.txt), save them into the app's `knowledge/` folder as `.md` files, and run `npm run knowledge`. This rebuilds the notes file the app ships with.
- **Production (planned):** the Collavue backend reads this folder on a schedule and re-indexes it, so edits go live without an app update.

## What not to put here

- Private details about customers or creators, phone numbers, or anything from real chats.
- Promises the team can't keep, for example guaranteed reach or sales.
- Legal or tax advice. Notes are general guidance. Point people to ASCI, the official rules and their accountant.

## Files in this folder

- **How to train Collavue Guide**: this doc.
- **Topic · Title** docs: the 47 guide notes.
- **articles.json**: the notes in the exact form the app reads. It is rebuilt from the notes, so don't edit it by hand.
