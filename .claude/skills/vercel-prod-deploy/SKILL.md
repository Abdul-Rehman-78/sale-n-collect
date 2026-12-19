---
name: vercel-prod-deploy
description: Deploy a Vercel project to production when the logged-in Vercel CLI account is not on the team plan, by amending the last commit's author to a team-member email before `vercel --prod`. Use this whenever the user asks to deploy to Vercel production, ship to prod, run `vercel --prod`, fix a "Git author must have access to the team" deployment error, or re-deploy a project under the no-team-plan workaround, even if they don't mention the author email or the workaround by name.
---

# Vercel production deploy (no team plan workaround)

This skill covers deploying to Vercel production from an account (`moizk678@gmail.com`) that is not a member of the Vercel team. Vercel rejects deployments whose latest commit author has no access to the team. The workaround is to amend the last commit so its author email is a team member's (`a.mughal2003@gmail.com`), deploy, push the amended commit, and then restore the local git email.

The source workflow lives at `/Users/moizkhan/projects/solotronicstech/vercel-deployment-steps (turn around for no vercel team plan).md`. This skill is the reusable version of it.

## Values used by this workflow

- Team author email (commit author): `a.mughal2003@gmail.com`
- Original local git email to restore: `moizk678@gmail.com`
- Git author name: whatever `git config user.name` returns, reused unchanged

If the user names a different team-member email, use that instead and say so.

## Before you start: confirm the two risky steps

Two steps are hard to reverse and affect shared state:

1. **Rewriting the last commit** changes its SHA and author on the local branch.
2. **Force pushing** overwrites the remote branch history.
3. **`vercel --prod`** deploys to the live production URL.

Confirm with the user before running steps 6, 8 and 9, unless they have already explicitly asked you to run the whole flow. Each confirmation is for that deploy only.

## Steps

Run these from the project root (the folder that has `.vercel/`).

1. **Check the Vercel CLI account.** `vercel whoami` shows which account is logged in. If it is not the expected account, switch with `vercel logout` followed by `vercel login`. Login opens a browser flow, so ask the user to complete it.

2. **Check the git author.** `git config user.email` and `git log --format='%ae' -5` show the current email and recent authors.

3. **Point the repo's git email at the team author.**
   ```bash
   git config user.email "a.mughal2003@gmail.com"
   ```
   This writes repo-local config only, which is intended.

4. **Amend the last commit's author.** Keep the message as is.
   ```bash
   git commit --amend --author="$(git config user.name) <a.mughal2003@gmail.com>" --no-edit
   ```
   If there are uncommitted changes the user wants in the deploy, commit them first. Do not fold unrelated changes into this amend.

5. **Verify the author.**
   ```bash
   git log --format='%an <%ae>' -1
   ```
   The output must end in `<a.mughal2003@gmail.com>`. Stop if it does not.

6. **Deploy to production** (confirm first):
   ```bash
   vercel --prod --yes
   ```
   `--yes` skips interactive prompts. If the deploy fails with the author error, the amend in step 4 did not take effect; re-check step 5.

7. **Push the amended commit** (confirm first, since this is a force push):
   ```bash
   git push --force-with-lease origin <current-branch>
   ```
   Use `--force-with-lease` rather than plain `--force`. It refuses the push if someone else has pushed to the remote branch since your last fetch, so you don't overwrite their commits. Use the branch the user is deploying from; the original doc hard-codes `main`, so check `git branch --show-current` first.

8. **Restore the local git email.**
   ```bash
   git config user.email "moizk678@gmail.com"
   ```
   Do this even if an earlier step failed, so future commits are not made under the team email by accident.

## Important notes

- The amended commit's author is recorded as a.mughal2003@gmail.com. Only use this workaround for a team member who knows and agreed to be credited as the author. Do not use it to make a deploy look like someone else's work.
- The Vercel project must already be linked (`.vercel/` exists). If it is not, run `vercel link` first.
- Commit SHAs change after step 4. Anyone who pulled the old commit needs to reset to the new one.

## Troubleshooting

**"Git author must have access to the team"**
1. Confirm the author in step 5 is an email with team access.
2. Amend the commit author again (step 4).
3. Redeploy (step 6).

**"Command requires confirmation"**
Add `--yes` to the `vercel` command.

**Push rejected as non-fast-forward after step 4**
This is expected, because the amend rewrote history. Use `--force-with-lease` (step 7). If it is rejected because the remote has new commits, fetch and inspect them before deciding anything. Do not force past them.

## Quick reference

```bash
vercel whoami                                                    # check CLI account
git config user.email "a.mughal2003@gmail.com"                   # team author email
git commit --amend --author="$(git config user.name) <a.mughal2003@gmail.com>" --no-edit
git log --format='%an <%ae>' -1                                  # verify author
vercel --prod --yes                                              # deploy to production
git push --force-with-lease origin <branch>                      # push amended commit
git config user.email "moizk678@gmail.com"                       # restore own email
```
