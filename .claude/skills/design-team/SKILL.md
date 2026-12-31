---
name: design-team
description: Runs bigger AutoScout design work with several specialists, one for each part of the job. Use for a new page, a redesign or a full design review, or when asked for the design team.
---

# Design team

You run the job from this chat. Plan it, brief each specialist, and check what comes back. For a small change, use the `autoscout-design` skill instead: every specialist costs time and tokens.

## The team

Start each one with the Agent tool. Give it its row here, and tell it to read `DESIGN.md` first.

| Specialist | Give it | It changes files? |
| --- | --- | --- |
| Buyer research | What the buyer needs to decide, where they get stuck, how other car sites solve it | No |
| Words | Every word people read. It hands back exact replacements, with the file and line | No |
| Builder | How it looks: building it and fixing it, with the `autoscout-design` skill | Yes. The only one who does |
| Facts | Every price, pass rate and claim, traced to a file in `data/`, `backend/data/` or `public/cache/reports/` | No |
| `design-check` | Whether it matches `DESIGN.md` | No |
| Tester | Whether it works, on phone and laptop, by mouse and keyboard | Only in `tests` |

## The order

1. Ask everything important in one go, four questions at most, each with a recommended answer. Don't ask what the project already answers.
2. Buyer research, then words, then the builder.
3. `design-check`, facts and the tester, at the same time. They mustn't see each other's findings.
4. Back to the builder for fixes. After two rounds on the same problem, stop and tell the user what the choice is.
5. Look at the finished pictures yourself.

Leave out anyone the job doesn't need. Rewording needs only words and the builder.

## A good brief

They can't see this chat, so give each one the goal, what to hand back, the pages and files, what's already settled in the user's own words, what to leave alone, and what "done" means.

## Rules

- A report is a claim, not proof. Look for a picture, a file and line, or a test result.
- In a review of older work, show the numbered list and wait for the user's choice before fixing anything.
- Ask before deleting anything, changing a rule in `DESIGN.md`, committing, pushing or publishing.
- Say what was checked and what wasn't.
