# Play Console forms (App content)

My reading of the app and of Google's help pages on 24 December 2026. You're the one declaring them.

## Open question: is a personal account allowed?

Google requires an organisation account for "health apps, such as medical apps and human subjects research apps". Its
definition of health apps elsewhere includes fitness and nutrition trackers. The pages don't settle it. **Ask Play Console
support before the closed test**, and keep the reply.

## Short answers

| Form | Answer |
|---|---|
| Privacy policy | https://jaskfit.jask-aran.com/privacy |
| Ads | No ads |
| App access | All functionality available without special access. Note for the reviewer below |
| Content rating | Utility / productivity type app; "No" to violence, sex, language, drugs, gambling, user interaction and location sharing |
| Target audience | 16–17 and 18 and over |
| News app / government app | No |
| Financial features | None |
| Health apps | Activity and fitness; Nutrition and weight management. Not a medical device |

**Reviewer note:** `No sign-in is needed. An account is optional (email code) and only syncs the log. Trends is free for 7 days
from first launch, then needs the jaskFit Pro subscription; everything else stays free.`

## Data safety

Does the app collect or share data: **Yes, collects**. Shares: **No** (Cloudflare, Nightmail and Google act as service
providers). Encrypted in transit: **Yes**. Users can request deletion: **Yes**,
https://jaskfit-account.jask-aran.com/delete-account

| Data type | Collected | Required? | Purpose | Why |
|---|---|---|---|---|
| Personal info: Email address | Yes | Optional | Account management | Sign-in |
| Personal info: User IDs | Yes | Optional | Account management | The account's id |
| Financial info: Purchase history | Yes | Optional | App functionality | Signed-in subscribers: the purchase reference |
| Photos and videos: Photos | Yes | Optional | App functionality | Label photos, only if switched on |
| App activity: Other user-generated content | Yes | Required | App functionality | Foods and exercises people type in |
| Device or other IDs | Yes | Required | App functionality, Fraud prevention | The random install id; phone model when signed in; ML Kit's installation id |
| App info and performance: Diagnostics | Yes | Required | Analytics | Google ML Kit's own performance data |

**Not declared:** meals, weight, workouts and progress photos. Photos never leave the phone. Synced copies of the rest are end-to-end encrypted, which Google says
need not be declared, and unsynced ones never leave the phone.

## Foreground service (`specialUse`)

**Description:**

    While a workout is running, jaskFit shows it in an ongoing notification: the current set, the workout clock and the rest countdown, with buttons to act on it. The user starts it by starting a workout and it stops when the workout is finished or discarded. It must run continuously so the rest timer ends on time while the screen is off or another app is in front; no other foreground service type covers a gym rest timer.

Google usually asks for a short screen recording: start a workout, finish a set, leave the app, show the notification
counting down. That has to be recorded on a phone.
