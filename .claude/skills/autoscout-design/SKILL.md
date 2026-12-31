---
name: autoscout-design
description: Designs, builds and writes screens that match AutoScout's design language, then has fresh eyes check the result. Use when adding or changing anything people can see or read in AutoScout, such as pages, car cards, charts, colours, spacing, movement or wording, or when asked whether something matches the design.
---

# AutoScout design

The guide is `DESIGN.md`, at the top of the project. The brand colours and movement are in `tailwind.config.js`.

## Before you build

1. Read all of `DESIGN.md`. It's short.
2. Open the screen you're changing and the closest one to it. New work should look like it was always there.
3. Look in `components/` for a part that already does the job.
4. If a missing answer would change the design, ask. Otherwise say what you're assuming and start.

## The rules that matter most

- The verdict comes first, then the reason, then the detail.
- One solid blue button on a page or in a window.
- Photos bring the colour. Everything else is white, grey and `brand` blue.
- Green, amber and red only for good, look closer and stop. Always with a word.
- Use `brand` and the other names, never a new hex value.
- Every price, pass rate and rating shows its source or date. Never make one up, even in a mock-up: use a real report from `public/cache/reports`.
- Nothing under 12px, and no `gray-400` for words.
- Plain UK English, on the buyer's side.

## Check it yourself

1. Start the app, then run `npm run design:check -- /the-page`. It costs nothing.
2. Open each picture and look. Reading the code isn't looking.
3. Try the longest name, a car with no photo and a car with no price.
4. Use it with only a keyboard.
5. Fix what's wrong with what you just made.

## Have someone else check it

You can't mark your own work. In Claude Code, start the `design-check` agent. In another tool, ask a different model to follow `review.md`, beside this file.

Tell the reviewer what the change is for, which files changed, where the pictures are and what's already settled. Don't tell it what you think is wrong.

## Finish

- Fix the reviewer's findings about what you just made. If you disagree with one, say why.
- List anything older, and let the user choose.
- Say what was checked and what wasn't.
