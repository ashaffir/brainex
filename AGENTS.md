# Repository Guidelines

## Project Structure

Brainex.fit uses browser JavaScript and a Python standard-library SQLite API. Start in `index.html` for the page shell, navigation, and practice dialog. Edit `app.js` for game rules, session state, scoring, and dashboard rendering. Edit `server.py` for score storage, summaries, and the daily rotation. Edit `style.css` for the training room, game boards, and responsive layouts. Keep artwork, fonts, and their license information in `assets/`.

## Local Development

Run `docker compose up -d --build --wait` from the project root. Use the address configured in `.env` to exercise the UI and score API together.

## Coding Conventions

Use two spaces for indentation, camelCase for JavaScript functions and variables, and lowercase hyphenated CSS class names. Keep game identifiers stable because saved sessions refer to those identifiers. Use the existing game registry and shared round and result handlers when updating practice behavior. Preserve keyboard access and visible focus indicators when editing controls.

## Verification

Run `node --check app.js` after changing game logic. Play both warm-ups and the full scored session of each affected game. Verify the arrow keys and timer where applicable. Check correct and incorrect answers, final scores, and progress after reloading. For Gallery Shift, verify that replay marks the two paintings that changed positions. Check the layout at a narrow mobile width.

## Change Review

The project began without Git history or an established commit convention. Describe the user-visible change and the checks performed when submitting work for review. Update `VERSION.md` and `CHANGELOG.md` together for code changes.
