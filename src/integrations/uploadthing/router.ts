import { createUploadthing, type FileRouter } from "uploadthing/express";
import { UploadThingError } from "uploadthing/server";
import { createClient, type User } from "@supabase/supabase-js";

// Read lazily: server.js imports this module before dotenv.config() runs.
function supabaseConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "",
    anonKey:
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      "",
  };
}

async function getAuthenticatedUser(authorizationHeader: string | undefined): Promise<User | null> {
  if (!authorizationHeader || !authorizationHeader.toLowerCase().startsWith("bearer ")) return null;

  const accessToken = authorizationHeader.slice(7).trim();
  const { url, anonKey } = supabaseConfig();
  if (!accessToken || !url || !anonKey) return null;

  try {
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await userClient.auth.getUser();
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

const f = createUploadthing();

export const uploadRouter = {
  mediaUploader: f({
    image: { maxFileSize: "8MB", maxFileCount: 4 },
    video: { maxFileSize: "128MB", maxFileCount: 2 },
    // Looney accepts audio files up to 50MB, so this limit must stay above that.
    audio: { maxFileSize: "64MB", maxFileCount: 3 },
  })
    .middleware(async ({ req }) => {
      const user = await getAuthenticatedUser(req.headers.authorization);
      if (!user) {
        throw new UploadThingError({
          code: "FORBIDDEN",
          message: "You must be signed in to upload files.",
        });
      }
      return { userId: user.id };
    })
    .onUploadComplete(({ file, metadata }) => {
      console.log("Upload complete:", {
        name: file.name,
        url: file.url,
        key: file.key,
        size: file.size,
        userId: metadata.userId,
      });
    }),
} satisfies FileRouter;

export type OurFileRouter = typeof uploadRouter;
