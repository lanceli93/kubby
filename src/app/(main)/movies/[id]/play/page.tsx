"use client";

import { useParams, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PlayerScreen, type VrLayout } from "@/components/player/player-screen";

interface MovieData {
  id: string;
  title: string;
  discCount?: number;
  userData?: {
    playbackPositionSeconds?: number;
    currentDisc?: number;
    vrLayout?: VrLayout | null;
  };
}

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const api = `/api/movies/${id}`;
  const [disc, setCurrentDisc] = useState<number | null>(null);

  const { data: movie } = useQuery<MovieData>({
    queryKey: ["movie-player", id],
    queryFn: async () => {
      const r = await fetch(api);
      if (!r.ok) throw new Error("Failed to fetch movie");
      return r.json();
    },
  });
  const totalDiscs = movie?.discCount ?? 1;
  // The disc in the URL, or the one that was playing last time
  if (movie && disc === null) setCurrentDisc(parseInt(searchParams.get("disc") ?? "", 10) || movie.userData?.currentDisc || 1);
  const currentDisc = disc ?? 1;

  // Compute startAt from URL or saved progress
  let startAt = 0;
  if (movie) {
    const tParam = searchParams.get("t");
    if (tParam) {
      startAt = parseInt(tParam, 10) || 0;
    } else if (movie.userData?.playbackPositionSeconds && !searchParams.get("disc")) {
      const savedDisc = movie.userData?.currentDisc ?? 1;
      if (savedDisc === currentDisc) {
        startAt = movie.userData.playbackPositionSeconds;
      }
    }
  }

  return (
    <PlayerScreen
      id={id}
      api={api}
      bookmarksKey={["movie-bookmarks", id]}
      ready={!!movie}
      title={movie?.title || ""}
      startAt={startAt}
      vrLayout={movie?.userData?.vrLayout}
      disc={{ current: currentDisc, total: totalDiscs }}
      subtitles
      onEnded={(save, rewind) => {
        if (currentDisc < totalDiscs) {
          const nextDisc = currentDisc + 1;
          void save({ seconds: 0, disc: nextDisc });
          setCurrentDisc(nextDisc);
          rewind();
        } else {
          void save({ seconds: 0, disc: 1 });
          fetch(`${api}/user-data`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isPlayed: true, currentDisc: 1 }),
          });
        }
      }}
    />
  );
}
