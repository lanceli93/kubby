import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { bookmarkIcons, movieBookmarks, userPreferences } from "@/lib/db/schema";
import { eq, and, sql } from "drizzle-orm";
import fs from "fs/promises";
import { resolveDataPath } from "@/lib/paths";

// GET /api/settings/bookmark-icons/[iconId] — cheap usage count, so the
// delete-confirm dialog can tell the user how many bookmarks reference this
// icon before they commit (mirrors /api/settings/dimension-usage).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ iconId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { iconId } = await params;

    const result = db
      .select({ count: sql<number>`count(*)` })
      .from(movieBookmarks)
      .where(and(eq(movieBookmarks.userId, session.user.id), eq(movieBookmarks.iconType, iconId)))
      .get();

    return NextResponse.json({ count: result?.count ?? 0 });
  } catch (err) {
    console.error("GET /api/settings/bookmark-icons/[iconId] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ iconId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { iconId } = await params;
    const body = await req.json();
    const { label, dotColor } = body;

    if (!label || !label.trim()) {
      return NextResponse.json({ error: "Label is required" }, { status: 400 });
    }

    // Verify ownership
    const icon = db
      .select()
      .from(bookmarkIcons)
      .where(and(eq(bookmarkIcons.id, iconId), eq(bookmarkIcons.userId, session.user.id)))
      .get();

    if (!icon) {
      return NextResponse.json({ error: "Icon not found" }, { status: 404 });
    }

    const updateData: { label: string; dotColor?: string } = { label: label.trim() };
    if (dotColor) updateData.dotColor = dotColor;
    db.update(bookmarkIcons)
      .set(updateData)
      .where(eq(bookmarkIcons.id, iconId))
      .run();

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("PUT /api/settings/bookmark-icons/[iconId] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ iconId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { iconId } = await params;

    // Verify ownership
    const icon = db
      .select()
      .from(bookmarkIcons)
      .where(and(eq(bookmarkIcons.id, iconId), eq(bookmarkIcons.userId, session.user.id)))
      .get();

    if (!icon) {
      return NextResponse.json({ error: "Icon not found" }, { status: 404 });
    }

    // Delete file from disk (imagePath is relative to the data dir, or legacy absolute)
    try {
      await fs.unlink(resolveDataPath(icon.imagePath));
    } catch { /* file may not exist */ }

    // Reset bookmarks using this icon to default "bookmark"
    db.update(movieBookmarks)
      .set({ iconType: "bookmark" })
      .where(and(
        eq(movieBookmarks.userId, session.user.id),
        eq(movieBookmarks.iconType, iconId),
      ))
      .run();

    // If this icon is the quick-bookmark template's current iconType, fall
    // back the template to the default "bookmark" icon too — otherwise the
    // template would keep pointing at a deleted icon.
    const prefs = db
      .select({ id: userPreferences.id, quickBookmarkTemplate: userPreferences.quickBookmarkTemplate })
      .from(userPreferences)
      .where(eq(userPreferences.userId, session.user.id))
      .get();
    if (prefs?.quickBookmarkTemplate) {
      try {
        const template = JSON.parse(prefs.quickBookmarkTemplate) as { iconType?: string; tags?: string[]; note?: string };
        if (template.iconType === iconId) {
          template.iconType = "bookmark";
          db.update(userPreferences)
            .set({ quickBookmarkTemplate: JSON.stringify(template) })
            .where(eq(userPreferences.id, prefs.id))
            .run();
        }
      } catch { /* corrupt template JSON — leave it as-is */ }
    }

    // Delete from DB
    db.delete(bookmarkIcons)
      .where(eq(bookmarkIcons.id, iconId))
      .run();

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/settings/bookmark-icons/[iconId] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
