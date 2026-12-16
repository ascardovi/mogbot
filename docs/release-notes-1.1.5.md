# Mogbot 1.1.5

## What's new in 1.1.5

- **Pictures where you put them** - Paste or drop a picture in the middle of a message and it stays there ([Image 1] at the caret), shown in place in the chat.
- **Your Chrome in project tabs and the Terminal** - Project tabs and the Terminal can use your own Chrome on any Claude account, following your Independence setting and never past Bold. Agents can read a tab's console and network requests, and you get one alarm when the link is down.
- **Mogbot for Chrome stays linked** - The extension (0.1.3) keeps its link to the app with no Chrome windows open.
- **A Pinned projects setting** - Pinned projects are off unless you turn them on in Settings, and agents never pin or register their scratch folders.

## Fixed

- **Out of usage after moving a chat** - A chat moved to another account no longer marks that account out of usage. A full usage reading with room clears a wrong mark, and the Usage page keeps each limit's own figure while an account waits for its refill.
- **Links in the terminal** - Links behind text in the terminal open in your browser.
- **File names with accents** - Files and folders with non-English characters in their names no longer stop an agent's turn.
- **Security updates** - A dependency with a known issue (cross-spawn) is updated.
