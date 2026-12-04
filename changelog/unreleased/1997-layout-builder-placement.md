---
type: changed
issue: 1997
---
The layout builder knows what each element is: an app frame or page construct (app shell, page shell, the page types) is a page root that is refused inside a container, with a visible reason on the drop line and status line, and replaces the root when added to a page that has content (one undo step); a page header is not a free drop target and there is one per parent.
