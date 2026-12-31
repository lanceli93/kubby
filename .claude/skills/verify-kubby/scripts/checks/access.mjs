import { ok, same } from "../lib.mjs";
import { BASE } from "../server.mjs";

export const access = [
  ["a stranger gets nothing", async ({ browser, film }) => {
    const context = await browser.newContext({ baseURL: BASE });
    try {
      const id = film("Film Direct").id;
      for (const url of ["/api/movies", "/api/photos", "/api/music/songs", "/api/libraries", `/api/movies/${id}`, `/api/movies/${id}/pipe`, `/api/movies/${id}/bookmarks`, "/movies"]) {
        const r = await context.request.get(url, { maxRedirects: 0 });
        ok([301, 302, 303, 307, 308, 401, 403].includes(r.status()), `${url} answered ${r.status()} without signing in`);
      }
      // The one exception, on purpose: PotPlayer, VLC and IINA open this address and have no cookies
      same((await context.request.get(`/api/movies/${id}/stream`, { headers: { Range: "bytes=0-99" } })).status(), 206, "the address for desktop players");
    } finally { await context.close(); }
  }],
  ["an ordinary user cannot change libraries or users", async ({ me, viewer }) => {
    // Its own library: if the guard is broken, the others must survive the try
    const { id } = (await me.api("/api/libraries", { method: "POST", data: { name: "V Spare", type: "movie", folderPaths: ["/nonexistent"] } })).body;
    const tries = [
      ["DELETE", `/api/libraries/${id}`], ["POST", `/api/libraries/${id}/scan`],
      ["POST", "/api/libraries", { name: "x", type: "movie", folderPaths: ["/tmp"] }],
      ["POST", "/api/users", { username: "x", password: "xxxxxxxx", isAdmin: true }],
    ];
    for (const [method, url, data] of tries) same((await viewer.api(url, { method, data })).status, 403, `${method} ${url}`);
    await me.api(`/api/libraries/${id}`, { method: "DELETE" });
  }],
  ["favourites and positions belong to one person", async ({ me, viewer, film }) => {
    const url = `/api/movies/${film("Film Direct").id}/user-data`;
    await me.api(url, { method: "PUT", data: { playbackPositionSeconds: 33, isFavorite: true } });
    same((await me.get(url)).playbackPositionSeconds, 33, "my own position");
    const other = (await viewer.api(url)).body;
    ok(!other?.playbackPositionSeconds && !other?.isFavorite, `another user sees them: ${JSON.stringify(other)}`);
  }],
];
