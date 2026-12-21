const MAX_URL_LENGTH = 2048;
const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

/** Return a normalized absolute HTTP(S) URL, or null for unsafe input. */
export function sanitizeHttpUrl(input: unknown): string | null {
    if (typeof input !== "string") return null;

    const trimmed = input.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_URL_LENGTH) return null;
    // Do not let the platform parser repair malformed input such as
    // https:///path into a different, valid-looking URL.
    if (!/^https?:\/\/[^\s/\\?#]/i.test(trimmed)) return null;

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }

    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return null;
    if (parsed.username !== "" || parsed.password !== "") return null;
    if (parsed.hostname === "") return null;

    return parsed.href;
}

export function isSafeHttpUrl(input: unknown): boolean {
    return sanitizeHttpUrl(input) !== null;
}

/** Return undefined for unsafe input so React omits the href attribute. */
export function safeHttpHref(input: unknown): string | undefined {
    return sanitizeHttpUrl(input) ?? undefined;
}
