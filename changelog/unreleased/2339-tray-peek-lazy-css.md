---
type: changed
issue: 2339
---
pk-tray loads the launcher-variant="peek" strip styles with its lazy swipe part, so a tray that does not peek no longer carries them (about 430 bytes gzip less in the tray stylesheet).
