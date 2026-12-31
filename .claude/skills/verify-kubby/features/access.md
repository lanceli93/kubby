# Access

## Sub-features
Login page; admins and ordinary users; favourites, ratings and positions per person.

## How to get to it (user POV)
Open Kubby: without a session every page leads to the login. Users are added in Dashboard → Users.

## Driving it with verify.mjs
`access`. A context without cookies asks for pages and APIs; the ordinary user tries to delete, scan and add; two people read the same film.

## Gotchas
- `/api/movies/{id}/stream` and the one for episodes are open **on purpose**: PotPlayer, VLC and IINA have no cookies. Any other open address is a bug.
- The try to delete uses a library of its own. With a broken guard it really is deleted.
