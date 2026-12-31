// Loaded into the server under test (--import): answers for TMDB, so scraping is tested offline and always gives the same.
// Every other address outside this machine is refused.
import fs from "node:fs";

export const ONLINE = {
  season: { name: "The Beginning", overview: "Season text from TMDB", air_date: "2015-03-01" },
  episodes: ["Beta Rises", "Beta Falls"].map((name, i) => ({ name, overview: `Episode text ${i + 1} from TMDB`, air_date: `2015-03-0${i + 1}`, vote_average: 8.1 + i / 10 })),
};

const show = { id: 77, name: "Show Beta", original_name: "Show Beta", overview: "Show text from TMDB", tagline: "", vote_average: 8, first_air_date: "2015-03-01", status: "Ended", number_of_seasons: 1, number_of_episodes: 2, episode_run_time: [1], genres: [], production_companies: [], origin_country: ["US"], poster_path: "/p.jpg", backdrop_path: "/b.jpg", credits: { cast: [], crew: [] }, keywords: { results: [] }, external_ids: { imdb_id: null, tvdb_id: null } };

function answer({ hostname, pathname }) {
  if (hostname === "image.tmdb.org") return new Response(fs.readFileSync(process.env.VERIFY_PICTURE), { headers: { "Content-Type": "image/jpeg" } });
  if (pathname === "/3/configuration") return Response.json({});
  if (pathname === "/3/search/tv") return Response.json({ results: [show] });
  if (pathname === "/3/tv/77") return Response.json(show);
  if (pathname === "/3/tv/77/season/1") return Response.json({ id: 771, season_number: 1, poster_path: "/s.jpg", ...ONLINE.season, episodes: ONLINE.episodes.map((e, i) => ({ season_number: 1, episode_number: i + 1, still_path: "/e.jpg", runtime: null, ...e })) });
  return new Response("{}", { status: 404 });
}

if (process.env.VERIFY_PICTURE) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (/(^|\.)(themoviedb|tmdb)\.org$/.test(url.hostname)) return answer(url);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error(`verify-kubby is offline: ${url.hostname}`);
    return real(input, init);
  };
}
