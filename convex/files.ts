import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const saveAfterUpload = mutation({
  args: {
    storageId: v.id("_storage"),
    name: v.string(),
    type: v.string(),
    size: v.number(),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("files", {
      storageId: args.storageId,
      name: args.name,
      type: args.type,
      size: args.size,
      createdAt: Date.now(),
    });
    return id;
  },
});

export const listFiles = query({
  args: {},
  handler: async (ctx) => {
    const files = await ctx
      .db
      .query("files")
      .withIndex("by_createdAt")
      .order("desc")
      .collect();

    const withUrls = await Promise.all(
      files.map(async (f) => ({
        ...f,
        url: await ctx.storage.getUrl(f.storageId),
      }))
    );
    return withUrls;
  },
});

export const deleteFile = mutation({
  args: { id: v.id("files") },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.id);
    if (!doc) return null;
    await ctx.storage.delete(doc.storageId);
    await ctx.db.delete(args.id);
    return args.id;
  },
});

export const deleteMany = mutation({
  args: { ids: v.array(v.id("files")) },
  handler: async (ctx, args) => {
    for (const id of args.ids) {
      const doc = await ctx.db.get(id);
      if (doc) {
        await ctx.storage.delete(doc.storageId);
        await ctx.db.delete(id);
      }
    }
    return args.ids;
  },
});
