import { supabase } from "@/integrations/supabase/client";
import type { PartnerPermissionId } from "@/lib/partners/permissions";

export interface ConsentAuthorization {
  authorizationId: string;
  clientId: string | null;
  clientName: string;
  clientLogoUrl: string | null;
  redirectUri: string | null;
  scopes: string[];
}

export interface ConsentAppInfo {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  permissions: PartnerPermissionId[];
}

export type LoadedAuthorization =
  | { status: "redirect"; redirectUrl: string }
  | { status: "ready"; authorization: ConsentAuthorization; app: ConsentAppInfo };

export async function postOAuthConsent<T>(body: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("You need to be signed in to continue.");

  const response = await fetch("/api/oauth-consent", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Request failed (${response.status})`);
  }
  return payload as T;
}

export async function loadAuthorization(authorizationId: string): Promise<LoadedAuthorization> {
  const payload = await postOAuthConsent<Record<string, unknown>>({
    action: "load",
    authorization_id: authorizationId,
  });

  if (payload.status === "redirect" && typeof payload.redirect_url === "string") {
    return { status: "redirect", redirectUrl: payload.redirect_url };
  }
  if (payload.status === "ready" && payload.authorization && payload.app) {
    return {
      status: "ready",
      authorization: payload.authorization as ConsentAuthorization,
      app: payload.app as ConsentAppInfo,
    };
  }
  throw new Error("Unexpected response from the consent service.");
}

export async function decideAuthorization(authorizationId: string, approve: boolean): Promise<string | null> {
  const payload = await postOAuthConsent<Record<string, unknown>>({
    action: "decide",
    authorization_id: authorizationId,
    approve,
  });
  return typeof payload.redirect_url === "string" ? payload.redirect_url : null;
}
