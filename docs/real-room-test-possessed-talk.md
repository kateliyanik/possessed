# Possessed Talk: real-room test (task 6, needs people)

Goal: find out whether a real room of 5 or more people can run a short talk with the app, and what feels wrong. This is a human step; Kiro cannot tick it for you.

## Before you start
1. In the `Kiroween 2026` folder run `npm start`.
2. Give it an HTTPS address that phones can reach (iPhones share tilt only over HTTPS):
   `cloudflared tunnel --url http://localhost:8787`
   Copy the `https://….trycloudflare.com` address it prints.
3. Open `https://<that address>/apps/possessed-talk/` on the laptop that is connected to the screen or projector. Press any key once so the browser allows sound.
4. Include at least one iPhone and one Android phone among the 5 or more people.

## The run (about 10 minutes)
Ask everyone to scan the QR code on the screen and tap the big start button. Then, with the demo deck:

| Slide | What to do | What you should see |
|---|---|---|
| 1 Title | Everyone sends a few ghosts: tap each of the three ghost buttons. On a phone with motion, also shake it once. | Ghosts float up; the mood line counts them by kind; a phone cannot send more than about 2 per second. |
| 2 Poll (4 options) | Half the room taps an answer. The others tilt towards an answer and hold for about a second. One person changes their vote. | Bars grow; "N of M have answered" matches the room; a changed vote moves (it does not add). A tie shows no highlighted row. |
| 3 Scale | Everyone picks a confidence level by touch. | Five bars and a room average. |
| 4 Text | Look at it. | Nothing to do; check it is readable from the back of the room. |
| 5 Questions | Three people type a question. Two of them type the same one. Press `A` to approve the first, `R` to reject the next, `D` to dismiss. | A merged question shows "Asked by 2 phones". The approved one appears large. No names anywhere. |
| 6 Thank you | Everyone sends a ghost to say goodbye. | Ghosts again. |

Also try, on one phone: turn Wi-Fi off for about 5 seconds, then on. Its candle should flicker and the phone should rejoin on its own with the right controls.
Press `Q` on slide 1 to open the question box on every phone, then `Q` again to close it. Press `M` to mute and unmute the sound.

## What to write down (paste it under Result in PIT-STOPS.md)
- Number of people, phones (iPhone/Android), and Wi-Fi or mobile data.
- Did the tilt vote work for everyone who tried? Anyone it misread? (Hold time is 0.8 s; tell Kiro if it feels too short or long.)
- Did any phone lose its controls, show the wrong slide, or need a reload?
- Was the text readable from the back of the room? Were the sounds too loud or annoying?
- Anything that confused people without you explaining it.
- Photos or a short clip help for the video, but only keep what people agreed to.

Then tell Kiro "Resume from PIT-STOPS.md".
