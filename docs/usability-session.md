# Usability session: the banner picker (Quick vs Advanced)

Goal: find out whether a new user can dress a banner texture without ever opening Advanced,
and what makes them reach for it. Three people, 20 minutes each, one at a time.

## Who
- 1 person who has never used the tool
- 1 person who has modded Assetto Corsa before
- 1 person who knows the tool already (control: do they miss the old layout?)

## Setup
- A track with at least one single-banner texture and one stacked sheet (e.g. algarve_portimao_2023).
- Tool on Quick (Advanced switch off). Screen and voice recorded, with their consent.
- Say nothing about Advanced. Do not explain the steps.

## Tasks (read aloud, one at a time, note the time)
1. Put this logo on the banner `<single texture>`. Done when they press Use this banner. Target: under 60 s.
2. Put a different logo on each part of `<stacked sheet>`. Target: under 3 min.
3. Make the logo darker and tilted so it looks like cloth. (Tests whether they find the hidden options.)
4. Make a brand-new banner from scratch. (Tests whether they find the Studio.)

## Watch for
- Hesitation of more than 5 s on one screen.
- Clicks on the Advanced switch: when, and why.
- Reading the "Advanced options in use" line: do they understand it?
- The stepper: do they know which part they are on, and that Keep is needed?

## Ask at the end
- What was the most confusing moment?
- What did you expect to find, and where?
- Would you want the Advanced controls on screen all the time? Why?

## Decide afterwards
- Task 1 over 60 s for 2 of 3 people: the happy path is still too heavy. Cut a step.
- Task 3 not finished by 2 of 3: the Advanced switch is not discoverable. Rename it or surface it.
- Everyone ignores the Advanced switch and finishes: leave it hidden.

The tool also counts, on this machine only, how often each step is edited (`usage` in
`banner-library.json`). Read it after the sessions to see which steps nobody touches.
