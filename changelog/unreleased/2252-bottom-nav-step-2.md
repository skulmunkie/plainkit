---
type: added
issue: 2252
---
The bottom navigation bar of `pk-app-shell` opens a child menu from a nav row that has children (the same upward menu as More), mirrors a row's badge on its bar item, hides while a text field in the page has focus (so it never rides over the virtual keyboard, and nothing moves) and returns on blur, moves focus along the bar with the arrow, Home and End keys, and says once in the console when a row has no icon and so lands under More. The new `bottom-nav-overflow="scroll"` keeps every row on the bar (a sideways-scrolling pill with the next item half cut, the current row scrolled into view) instead of the default More menu, and bar items now line up on one icon line and one label line, with a long label clamped to one line.
