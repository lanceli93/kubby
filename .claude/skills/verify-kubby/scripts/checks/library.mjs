import { EXPECT } from "../fixtures.mjs";
import fs from "node:fs";
import path from "node:path";
import { ONLINE } from "../fake-tmdb.mjs";
import { ok, same } from "../lib.mjs";
import { WORK } from "../server.mjs";

const list = (b) => (Array.isArray(b) ? b : b.items ?? b.movies ?? b.albums ?? b.artists ?? b.songs ?? b.tracks);
const names = (b, key = "title") => list(b).map((x) => x[key]).sort();
const sorted = (a) => [...a].sort();

export const cinema = [
  ["the wall shows every film and opens one", async ({ me }) => {
    await me.page.goto("/movies?libraryId=all");
    await me.until(() => me.page.locator("a[data-wall-index]").count().then((n) => n > 0), "no films on the wall");
    const films = me.page.locator("a[data-wall-index]");
    const labels = await films.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    for (const f of EXPECT.films) ok(labels.some((l) => l.includes(f)), `"${f}" is missing on the wall: ${labels.join(" | ")}`);
    same(labels.length, EXPECT.films.length, "films on the wall");
    await me.shot("cinema-wall");
    const box = await me.page.locator(`a[data-wall-index][aria-label*="${EXPECT.films[0]}"]`).boundingBox();
    await me.page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
    await me.page.waitForURL(/\/movies\/[\w-]{36}/, { timeout: 10000 });
    await me.page.getByRole("heading", { name: EXPECT.films[0] }).first().waitFor();
    await me.page.getByText(EXPECT.actor).first().waitFor();
    await me.shot("cinema-film");
  }],
  ["a favourite is still one after a reload", async ({ me, film }) => {
    await me.page.goto(`/movies/${film(EXPECT.films[1]).id}`);
    await me.page.getByRole("button", { name: "Favorite", exact: true }).first().click();
    await me.until(async () => names(await me.get("/api/movies?filter=favorites")).includes(EXPECT.films[1]), "the server does not know the favourite");
    await me.page.reload();
    await me.until(() => me.page.locator('button[aria-pressed="true"]').count(), "the heart is empty after the reload");
  }],
  ["search finds a film and its cast", async ({ me }) => {
    await me.page.goto(`/search?q=${encodeURIComponent("Matroska")}`);
    await me.page.getByText(EXPECT.films[1]).first().waitFor();
    ok(!(await me.page.getByText(EXPECT.films[0]).count()), "search shows a film that does not match");
    await me.page.goto(`/search?q=${encodeURIComponent("Ada")}`);
    await me.page.getByText(EXPECT.actor).first().waitFor();
  }],
];

/** A library that TMDB is asked for, on a copy of its own; gone afterwards. */
async function scraped(me, run) {
  const root = path.join(WORK, "library", `online-${Date.now()}`), folder = path.join(root, "Show Beta (2015)");
  fs.cpSync(path.join(WORK, "media/tv-online"), root, { recursive: true, preserveTimestamps: true });
  same((await me.api("/api/settings/scraper", { method: "PUT", data: { tmdbApiKey: "verify-key" } })).status, 200, "saving the TMDB key");
  const { id } = (await me.api("/api/libraries", { method: "POST", data: { name: "V Online", type: "tvshow", folderPaths: [root], scraperEnabled: true } })).body;
  try {
    await me.scan(id);
    const season = async () => { const [show] = await me.get(`/api/tv?libraryId=${id}`); return (await me.get(`/api/tv/${show.id}`)).seasons[0]; };
    await run({
      id, folder, episodes: async () => (await season()).episodes,
      details: async () => {
        const s = await season();
        return { season: [s.title, s.overview, s.premiereDate, !!s.posterPath], episodes: s.episodes.map((e) => [e.title, e.overview, e.airDate, e.communityRating, !!e.stillPath]) };
      },
    });
  } finally { await me.api(`/api/libraries/${id}`, { method: "DELETE" }); }
}

export const tv = [
  ["the show page lists the episodes of its seasons", async ({ me, show }) => {
    await me.page.goto(`/tv/${show.id}`);
    await me.page.getByRole("heading", { name: EXPECT.show }).first().waitFor();
    await me.page.getByText("Episodes", { exact: true }).first().click();
    const { seasons } = await me.get(`/api/tv/${show.id}`);
    same(seasons.map((s) => s.episodes.length), [2, 1], "episodes per season");
    for (const e of seasons[0].episodes) await me.page.getByText(e.title).first().waitFor({ timeout: 10000 });
    await me.shot("tv-show");
  }],
  ["episodes have the titles of their NFO files, also after a second scan", async ({ me, show, libraries }) => {
    await me.scan(libraries.tvshow);
    same((await me.get(`/api/tv/${show.id}`)).seasons.flatMap((s) => s.episodes.map((e) => e.title)), EXPECT.episodes, "episode titles");
  }],
  ["a second scan keeps what TMDB gave", async ({ me }) => scraped(me, async ({ id, details }) => {
    const expected = { season: [...Object.values(ONLINE.season), true], episodes: ONLINE.episodes.map((e) => [...Object.values(e), true]) };
    same(await details(), expected, "after the first scan");
    await me.scan(id);
    same(await details(), expected, "after the second scan");
  })],
  ["the NFO of an episode wins, in every field, also when it is edited", async ({ me }) => scraped(me, async ({ id, folder, details, episodes }) => {
    const nfo = (file, ...blocks) => fs.writeFileSync(path.join(folder, "Season 01", file), blocks.map((b) => `<episodedetails>${b}</episodedetails>`).join("\n"));
    // Two blocks: what Kodi writes for a file with two episodes. A title of digits stays as it is.
    nfo("Show Beta S01E01.nfo", "<title>007</title><plot>Caf&#233; &amp; bar</plot><aired>2020-02-02</aired><rating>5.5</rating><runtime>47</runtime>", "<title>Second half</title>");
    nfo("Show Beta S01E02.nfo", "<title>Mine</title><plot>Some <b>bold</b> text</plot>");
    await me.scan(id);
    const [one, two] = (await details()).episodes;
    same(one, ["007", "Café & bar", "2020-02-02", 5.5, true], "episode 1");
    same((await episodes())[0].runtimeMinutes, 47, "its running time");
    ok(two[0] === "Mine" && !String(two[1]).includes("[object"), `episode 2: ${JSON.stringify(two)}`);
    nfo("Show Beta S01E02.nfo", "<title>Edited</title>");
    await me.scan(id);
    same((await details()).episodes[1][0], "Edited", "the title after editing the NFO");
  })],
  ["a renamed episode keeps everything, a second copy does not stop the scan", async ({ me }) => scraped(me, async ({ id, folder, details, episodes }) => {
    const at = (name) => path.join(folder, "Season 01", name), before = await details(), [first] = await episodes();
    await me.api(`/api/tv/episodes/${first.id}/user-data`, { method: "PUT", data: { playbackPositionSeconds: 3 } });
    fs.renameSync(at("Show Beta S01E01.mp4"), at("Show Beta S01E01 1080p.mp4"));
    await me.scan(id);
    same(await details(), before, "after renaming the file");
    same((await me.get(`/api/tv/episodes/${first.id}/user-data`)).playbackPositionSeconds, 3, "the position");
    ok((await me.context.request.get(`/api/tv/episodes/${first.id}/stream`, { headers: { Range: "bytes=0-9" } })).status() === 206, "the renamed file does not play");
    fs.copyFileSync(at("Show Beta S01E02.mp4"), at("Show Beta S01E02 copy.mp4"));
    await me.scan(id, 1);
    same(await details(), before, "with two files for episode 2");
    same((await me.get(`/api/tv?libraryId=${id}`))[0].episodeCount, 2, "the number of episodes on the wall");
    // A sample beside the film of a release is not the episode, whatever its name
    fs.mkdirSync(at("A/Sample"), { recursive: true });
    fs.copyFileSync(at("Show Beta S01E02 copy.mp4"), at("A/Sample/show.beta.s01e03.sample.mp4"));
    fs.renameSync(at("Show Beta S01E02 copy.mp4"), at("Show Beta S01E03.mp4"));
    await me.scan(id);
    const all = await episodes();
    same(all.length, 3, "episodes");
    ok(!JSON.stringify(await me.get(`/api/tv/episodes/${all[2].id}`)).includes("sample"), "the sample took the place of episode 3");
  })],
  ["a show without NFO keeps what was typed in", async ({ me, show, libraries }) => {
    const file = path.join(WORK, "library/tv", `${EXPECT.show} (2010)`, "tvshow.nfo"), text = fs.readFileSync(file);
    fs.rmSync(file);
    try {
      await me.scan(libraries.tvshow); // Kubby has to know that the NFO is gone, or saving writes it again
      ok((await me.api(`/api/tv/${show.id}`, { method: "PUT", data: { title: "Typed in", overview: "By hand" } })).status < 300, "saving the show failed");
      await me.scan(libraries.tvshow);
      const { title, overview } = await me.get(`/api/tv/${show.id}`);
      same([title, overview], ["Typed in", "By hand"], "the show after a scan");
    } finally {
      fs.writeFileSync(file, text);
      await me.scan(libraries.tvshow);
    }
  }],
  ["a show without NFO moves to the library its folder is given to, with its cast", async ({ me }) => {
    const folder = path.join(WORK, "library", `moving-${Date.now()}`), show = path.join(folder, "Show Gamma (2012)");
    fs.cpSync(path.join(WORK, "media/tv-online/Show Beta (2015)"), show, { recursive: true });
    fs.writeFileSync(path.join(show, "tvshow.nfo"), `<tvshow><title>Show Gamma</title><actor><name>Gil Example</name></actor></tvshow>`);
    const add = async (name, folders) => (await me.api("/api/libraries", { method: "POST", data: { name, type: "tvshow", folderPaths: folders } })).body.id;
    const empty = fs.mkdtempSync(path.join(WORK, "library/empty-")), from = await add("V From", [empty, folder]);
    let to;
    try {
      await me.scan(from);
      fs.rmSync(path.join(show, "tvshow.nfo"));
      await me.api(`/api/libraries/${from}`, { method: "PUT", data: { name: "V From", folderPaths: [empty] } });
      to = await add("V To", [folder]);
      await me.scan(to);
      const moved = await me.get(`/api/tv?libraryId=${to}`);
      same(names(moved), ["Show Gamma"], "the new library");
      same(names(await me.get(`/api/tv?libraryId=${from}`)), [], "the old library");
      ok(JSON.stringify(await me.get(`/api/tv/${moved[0].id}`)).includes("Gil Example"), "the cast is gone");
    } finally { for (const id of [from, to]) if (id) await me.api(`/api/libraries/${id}`, { method: "DELETE" }); }
  }],
  ["an episode plays and N goes to the next one", async ({ me, episodes }) => {
    await me.page.goto(`/tv/episodes/${episodes[0].id}/play?t=0`);
    await me.plays("episode 1 (mp4)");
    await me.page.keyboard.press("n");
    await me.page.waitForURL(`**/tv/episodes/${episodes[1].id}/play*`, { timeout: 10000 });
    await me.plays("episode 2 (mkv)");
    await me.shot("tv-episode");
  }],
  ["a watched episode moves Next Up along", async ({ me, episodes }) => {
    await me.api(`/api/tv/episodes/${episodes[0].id}/user-data`, { method: "PUT", data: { isPlayed: true } });
    await me.api(`/api/tv/episodes/${episodes[1].id}/user-data`, { method: "PUT", data: { isPlayed: true } });
    const next = JSON.stringify(await me.get("/api/tv?filter=next-up"));
    ok(next.includes(episodes[2].id), `Next Up does not offer season 2: ${next.slice(0, 300)}`);
  }],
];

const openPhoto = async (me, name) => {
  await me.page.goto("/photos");
  const item = (await me.get("/api/photos?limit=100")).items.find((p) => p.fileName === name);
  ok(item, `${name} is not in the library`);
  await me.page.locator(`[data-id="${item.id}"]`).click();
  await me.page.getByRole("dialog", { name }).waitFor();
};
const photoVideo = (name, known) => [`${name} plays in the viewer`, async ({ me }) => { await openPhoto(me, name); await me.plays(name); }, known];

export const photos = [
  ["the timeline shows every photo and opens one sharp", async ({ me }) => {
    await me.page.goto("/photos");
    const total = EXPECT.photos.length + EXPECT.photoVideos.length;
    await me.until(() => me.page.locator("[data-id]").count().then((n) => n === total), `the timeline does not show ${total} items`);
    await me.shot("photos-timeline");
    await openPhoto(me, "photo-red.jpg");
    await me.until(() => me.page.locator('[role=dialog] img[data-layer="sharp"]').evaluateAll((i) => i.some((x) => x.naturalWidth === 1600)), "the full picture never came");
  }],
  photoVideo("video-h264.mp4"),
  photoVideo("video-h264.mov"),
  photoVideo("video-mpeg4.mov"),
  photoVideo("video-hevc.mov", { bug: "HEVC videos in the photo library stay black", error: "video-hevc.mov: no picture" }),
];

export const music = [
  ["an album plays from its page and goes to the next track", async ({ me }) => {
    await me.page.goto("/music");
    const album = me.page.locator(`a[data-wall-index][aria-label*="${EXPECT.album}"]`);
    await album.waitFor();
    const box = await album.boundingBox();
    await me.page.mouse.click(box.x + box.width / 2, box.y + box.height / 3); // the picture is drawn by the stage
    await me.page.waitForURL(/\/music\/albums\//);
    await me.page.getByRole("button", { name: "Play All" }).first().click();
    const clock = () => me.page.evaluate(() => { const a = [...window.__playing].find((e) => !e.paused); return a ? { t: a.currentTime, src: a.currentSrc } : null; });
    const first = await me.until(async () => { const a = await clock(); return a?.t > 1 ? a : null; }, "no sound is playing");
    await me.shot("music-album");
    await me.page.getByRole("button", { name: /next/i }).first().click();
    await me.until(async () => { const a = await clock(); return a && a.src !== first.src && a.t > 0.5; }, "Next does not start the second track");
  }],
];

export const separation = [
  // Every domain lives in one libraries table: anything that forgets to ask for its own type shows up here
  ["each domain lists its own things and nothing else", async ({ me }) => {
    same(names(await me.get("/api/movies?limit=100")), sorted(EXPECT.films), "films");
    same(names(await me.get("/api/tv?limit=100")), [EXPECT.show], "shows");
    same(names(await me.get("/api/photos?limit=100"), "fileName"), sorted([...EXPECT.photos, ...EXPECT.photoVideos]), "photos");
    same(names(await me.get("/api/music/albums")), [EXPECT.album], "albums");
    same(names(await me.get("/api/music/songs")), sorted(EXPECT.tracks), "songs");
  }],
  ["the film home has film libraries only", async ({ me }) => {
    const shelf = JSON.stringify(await me.get("/api/libraries/shelf"));
    ok(shelf.includes("V Films"), "the film library is not on the shelf");
    for (const other of ["V Shows", "V Photos", "V Music"]) ok(!shelf.includes(other), `${other} is on the shelf of the films`);
    await me.page.goto("/movies");
    await me.until(() => me.page.locator("a[data-wall-index]").count().then((n) => n > 0), "the film home is empty");
    const labels = (await me.page.locator("a[data-wall-index]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).join(" | ");
    for (const other of ["V Shows", "V Photos", "V Music", EXPECT.show]) ok(!labels.includes(other), `${other} is on the film home: ${labels}`);
  }],
  ["deleting the photo library leaves the others alone", async ({ me, libraries }) => {
    const { status } = await me.api(`/api/libraries/${libraries.photo}`, { method: "DELETE" });
    ok(status < 300, `DELETE answered ${status}`);
    same((await me.get("/api/photos?limit=100")).items.length, 0, "photos left");
    same(names(await me.get("/api/movies?limit=100")), sorted(EXPECT.films), "films afterwards");
    same(names(await me.get("/api/tv?limit=100")), [EXPECT.show], "shows afterwards");
    same(names(await me.get("/api/music/songs")), sorted(EXPECT.tracks), "songs afterwards");
  }],
];
