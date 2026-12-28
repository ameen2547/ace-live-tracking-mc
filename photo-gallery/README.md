# Photo gallery (คลังรูปภาพ)

A page that shows pictures from Google Drive and Google Photos links as albums. Made for the live version v182 (build `2026-12-27-acedata`).

- `PhotoGallery.js`: server. Reads the links without signing in, so only links shared with "anyone with the link" work and private folders cannot leak. Sheets `Photo_Gallery` (links) and `Photo_Gallery_Cards` (covers) are made at the first save.
- `PhotoAlbum.html`: the public page of one album.
- `block.html`: the page. Nothing is asked for until it is opened; albums arrive about 60 pictures at a time, at most 6 pictures load at once.
- `i18n.json`: English and Chinese texts.
- `apply.js <folder>`: adds all of it to a copy of the live files. Writes nothing when an anchor is missing.

Only SUPER_ADMIN adds, changes or deletes albums. Everyone signed in can look and share. A custom role needs the page "คลังรูปภาพ" ticked.

An album's share link uses the page name `photoAlbum` + 20 letters, because the desktop and Android apps pass on nothing but a page name made of letters. It goes through the same dialog, login and shortener as every other page.

Google has no official API for these pages. If pictures stop appearing, look at `pgFolderRead_` (Drive) and `pgAlbum*` (Google Photos).

Look and features follow the gallery of ACE Portal: home, albums by year, month and category, view and download counts, choosing pictures, download as one zip (originals come through the server), a chosen cover, albums only the super admin sees.

`PhotoAlbum.html` is the page behind a public link (`?album=<token>`, hook in `doGet`). Public links are off until SUPER_ADMIN turns one on for an album; turning it off kills that address. Sheet `Photo_Gallery_Public`.

`apply.js` installs on v182 and renews the first version in v183.

Tests: `server.test.js`, `page.test.js` (with `fake-google.js`), and `live-check.js` for real links.
