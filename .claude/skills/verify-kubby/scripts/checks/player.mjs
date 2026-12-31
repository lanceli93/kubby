import { EXPECT } from "../fixtures.mjs";
import { ok } from "../lib.mjs";
import { ffmpegCount } from "../server.mjs";

const jump = (me, x) => me.page.keyboard.press(String(x)); // 5 = half way

const plays = (title, how) => [`${title} (${how}) plays and jumps`, async ({ me, film }) => {
  await me.page.goto(`/movies/${film(title).id}/play?t=0`);
  await me.plays(title);
  await jump(me, 5);
  await me.until(async () => (await me.video()).time >= 59, "the jump to the middle did not land");
  const v = await me.plays(`${title} after the jump`);
  ok(v.time >= 59 && v.time < 75, `after the jump to 60 s the clock says ${v.time.toFixed(1)}`);
  await me.shot(`player-${title.split(" ")[1].toLowerCase()}`);
}];

const toTheMiddle = async (me, film) => {
  const id = film(EXPECT.films[1]).id;
  await me.api(`/api/movies/${id}/user-data`, { method: "PUT", data: { playbackPositionSeconds: 0 } });
  // From the film's page, as a person gets there: Back needs a page to go back to
  await me.page.goto(`/movies/${id}`);
  await me.page.getByRole("button", { name: /^Play/ }).first().click();
  await me.page.waitForURL("**/play*");
  await me.plays("the film");
  await jump(me, 5);
  await me.until(async () => (await me.video()).time > 60.5, "the jump did not land");
};
const goesOn = async (me, film) => {
  const id = film(EXPECT.films[1]).id;
  await me.until(async () => (await me.get(`/api/movies/${id}/user-data`)).playbackPositionSeconds >= 60, "the position was not saved", 5);
  await me.page.goto(`/movies/${id}/play`);
  const v = await me.plays("opened again");
  ok(v.time > 55 && v.time < 80, `opened again at ${v.time.toFixed(1)} s instead of about 60`);
};

export const player = [
  plays(EXPECT.films[0], "mp4, as it is"),
  plays(EXPECT.films[1], "mkv with AC3 5.1, sound converted"),
  plays(EXPECT.films[2], "avi, converted"),
  ["the subtitle is shown at its time", async ({ me, film }) => {
    await me.page.goto(`/movies/${film(EXPECT.films[1]).id}/play?t=12`);
    await me.plays("the film");
    const shown = () => me.page.getByText(EXPECT.subtitle).count();
    if (!(await shown())) await me.page.keyboard.press("c"); // the key goes through the subtitle tracks
    await me.until(shown, "no subtitle");
    await me.shot("player-subtitle");
  }],
  ["playing goes on where Back left it", async ({ me, film }) => {
    await toTheMiddle(me, film);
    await me.page.mouse.move(600, 300);
    await me.page.mouse.move(620, 320); // shows the controls
    await me.page.getByRole("button", { name: "Back", exact: true }).click();
    await me.page.waitForURL((u) => !u.pathname.endsWith("/play"));
    await goesOn(me, film);
  }],
  ["playing goes on after the tab was closed", async ({ me, film }) => {
    await toTheMiddle(me, film);
    await me.page.goto("about:blank"); // what closing or reloading does to the page
    await goesOn(me, film);
  }, { bug: "Closing the tab loses the position", error: "the position was not saved" }],
  ["no ffmpeg is left after leaving the player", async ({ me, film }) => {
    await me.page.goto(`/movies/${film(EXPECT.films[2]).id}/play?t=0`);
    await me.plays("the film");
    await me.page.goto("/movies");
    await me.until(() => ffmpegCount() === 0, "ffmpeg is still running", 10);
  }],
];
