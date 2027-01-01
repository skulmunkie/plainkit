---
type: notes
issue: 2233
---
The app shell's nav-hidden slide keeps layout shift at 0 only when toggles are at least one slide duration (150 ms) apart; interrupting a slide can shift right-anchored content such as a header picker. Space route changes that toggle it further apart, or accept the shift.
