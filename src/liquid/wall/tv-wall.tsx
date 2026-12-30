"use client";

import { TV } from "./domain";
import { LiquidWall } from "./liquid-wall";

// The domain holds functions, so it can't be handed over by a page on the server.
export const TvWall = () => <LiquidWall domain={TV} />;
