# 05: Limit failed login attempts

Status: ready-for-agent

**Blocked by:** 01 (Seed the first admin and log in)

**Spec:** [Employee authentication](../spec.md)

**What to build:** After 5 failed logins for a username, further logins for it are blocked until 15 minutes have passed since the first failure, so passwords cannot be guessed.

- [ ] After 5 failed attempts within the window, a login for that username returns `429 too_many_attempts` with `Retry-After`, even with the right password.
- [ ] The window starts at the first failed attempt. When it ends, the employee can log in again.
- [ ] A successful login before the block clears the counter.
- [ ] Unknown usernames are counted and blocked in the same way, so the response does not reveal which usernames exist.
- [ ] Usernames that differ only in letter case share a counter.
- [ ] A block on one username does not affect logins for another.
- [ ] Parallel requests cannot get more than 5 passwords checked in one window.
- [ ] Existing sessions of a blocked employee keep working.
- [ ] Counters are kept in memory per application instance, and expired ones are removed.
- [ ] Tests go through the HTTP interface and fake `Date` to move time.
- [ ] The README describes the limit.
