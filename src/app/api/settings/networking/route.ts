import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { requireAdmin } from "@/lib/auth-guard";

// The desktop launcher passes the real config.json location (it lives in the
// OS-default dir, not under a custom data dir). Dev/Docker fall back to the
// data dir.
const configPath =
  process.env.KUBBY_CONFIG_PATH ||
  path.join(process.env.KUBBY_DATA_DIR || "./data", "config.json");

// Other fields (e.g. the launcher's dataDir) are preserved by read-modify-write.
interface ConfigJson {
  port: number;
  [key: string]: unknown;
}

function readConfig(): ConfigJson {
  try {
    const raw = fs.readFileSync(configPath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return { port: 8665 };
  }
}

function writeConfig(cfg: ConfigJson) {
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), "utf-8");
}

// GET /api/settings/networking
export async function GET() {
  const guard = await requireAdmin();
  if (guard instanceof NextResponse) return guard;

  try {
    const cfg = readConfig();
    const isDocker = process.env.KUBBY_DOCKER === "1";
    const runtimePort = parseInt(process.env.PORT || "8665", 10);

    return NextResponse.json({
      port: cfg.port || 8665,
      runtime: { port: runtimePort },
      isDocker,
    });
  } catch (error) {
    console.error("Get networking settings error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/settings/networking
export async function PUT(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard instanceof NextResponse) return guard;

  try {
    const isDocker = process.env.KUBBY_DOCKER === "1";
    if (isDocker) {
      return NextResponse.json(
        { error: "Networking settings cannot be changed in Docker mode. Use environment variables instead." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { port } = body;

    if (typeof port !== "number" || !Number.isInteger(port) || port < 1024 || port > 65535) {
      return NextResponse.json(
        { error: "Port must be an integer between 1024 and 65535" },
        { status: 400 }
      );
    }

    const cfg = readConfig();
    cfg.port = port;
    writeConfig(cfg);

    return NextResponse.json({ restartRequired: true });
  } catch (error) {
    console.error("Update networking settings error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
