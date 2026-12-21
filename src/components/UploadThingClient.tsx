import { generateUploadButton, generateReactHelpers } from "@uploadthing/react";
import type { OurFileRouter } from "@/integrations/uploadthing/router";
import { supabase } from "@/integrations/supabase/client";

const UPLOADTHING_URL = "/api/uploadthing";

// UploadThing also uses this fetch for third-party presigned URLs. Attach the
// bearer token only to our own endpoint so it cannot leak to an ingest host.
const authFetch: typeof fetch = async (input, init) => {
  const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

  let isOwnEndpoint = false;
  try {
    const url = new URL(rawUrl, window.location.origin);
    isOwnEndpoint =
      url.origin === window.location.origin &&
      (url.pathname === UPLOADTHING_URL || url.pathname.startsWith(`${UPLOADTHING_URL}/`));
  } catch {
    isOwnEndpoint = false;
  }

  if (isOwnEndpoint) {
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (accessToken) {
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        headers.set("Authorization", `Bearer ${accessToken}`);
        init = { ...init, headers };
      }
    } catch {
      // The server rejects requests without a valid bearer token.
    }
  }

  return fetch(input, init);
};

export const UploadButton = generateUploadButton<OurFileRouter>({
  url: UPLOADTHING_URL,
  fetch: authFetch,
});

export const { useUploadThing } = generateReactHelpers<OurFileRouter>({
  url: UPLOADTHING_URL,
  fetch: authFetch,
});
