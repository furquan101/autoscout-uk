---
name: design-review
description: Checks what people can see in AutoScout against DESIGN.md, then walks the user through the fixes before making any. Use before committing a visible change, after restyling a page or component, and when asked for a design review or a visual check.
---

# Design review

The review finds faults. The user decides. You fix only what they choose.

1. **Run it.** Start the app, then `npm run design:check -- /page /another-page` for the pages that changed, or with no pages for the main ones. If nothing people can see has changed, say so and carry on.
2. **Check it finished.** If a page says NOT CHECKED, tell the user which and why. Never call a part-finished review a pass.
3. **Look at every picture.** Measuring finds small text. It can't see that something is in the wrong place, so go through the list in `.claude/skills/autoscout-design/review.md` yourself.
4. **Look for false alarms.** Read `.design-check/findings.json`. If something in it is wrong, say so and why. Photos may be missing because of your network, not the code.
5. **Walk them through it.** List each numbered fix in a line: what's wrong, what it will become and where. Then stop and ask which to fix.
6. **Fix only what they chose.** Find the cause: one shared part is often behind several pages.
7. **Run it again** on the same pages, and show what's left.

Don't change a rule in `DESIGN.md`, or the check itself, to make a finding go away. If a rule looks wrong, ask.
