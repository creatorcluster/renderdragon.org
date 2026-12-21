import test from "node:test";
import assert from "node:assert/strict";
import { isSafeHttpUrl, safeHttpHref, sanitizeHttpUrl } from "./urlSanitizer.ts";

test("preserves valid http/https links in normalized form", () => {
    assert.equal(sanitizeHttpUrl("https://example.com"), "https://example.com/");
    assert.equal(sanitizeHttpUrl("http://example.com/path?q=1#f"), "http://example.com/path?q=1#f");
    assert.equal(sanitizeHttpUrl("https://example.com:8443/x"), "https://example.com:8443/x");
    assert.equal(sanitizeHttpUrl("https://example.com:443/"), "https://example.com/");
    assert.equal(sanitizeHttpUrl("HTTPS://EXAMPLE.COM/Path"), "https://example.com/Path");
    assert.equal(sanitizeHttpUrl("  https://example.com/x  "), "https://example.com/x");
    assert.equal(sanitizeHttpUrl("https://exämple.com/"), "https://xn--exmple-cua.com/");
    assert.equal(isSafeHttpUrl("https://example.com"), true);
    assert.equal(safeHttpHref("https://example.com"), "https://example.com/");
});

test("rejects dangerous schemes", () => {
    const bad = [
        "javascript:alert(1)",
        "JaVaScRiPt:alert(1)",
        "java\tscript:alert(1)",
        "java\nscript:alert(1)",
        "\u0001javascript:alert(1)",
        "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
        "vbscript:msgbox(1)",
        "blob:https://example.com/uuid",
        "file:///etc/passwd",
        "ftp://example.com/x",
    ];
    for (const url of bad) {
        assert.equal(sanitizeHttpUrl(url), null, url);
        assert.equal(isSafeHttpUrl(url), false, url);
        assert.equal(safeHttpHref(url), undefined, url);
    }
});

test("rejects credential-tricking URLs and normalizes backslashes before use", () => {
    assert.equal(sanitizeHttpUrl("https://trusted.com@evil.com/"), null);
    assert.equal(sanitizeHttpUrl("https://user:pass@example.com/"), null);
    assert.equal(sanitizeHttpUrl("//trusted.com@evil.com/"), null);
    assert.equal(sanitizeHttpUrl("https://evil.com\\@trusted.com/"), "https://evil.com/@trusted.com/");
    assert.equal(sanitizeHttpUrl("https://@example.com/"), "https://example.com/");
});

test("rejects non-absolute, empty, malformed and non-string input", () => {
    const bad = [
        "//evil.com/x",
        "/profile/x",
        "example.com",
        "https:/example.com",
        "https:///path",
        "https:////evil.com",
        "",
        "   ",
        "https://example.com:bad/",
        "https://exa mple.com/",
    ];
    for (const url of bad) {
        assert.equal(sanitizeHttpUrl(url), null, url);
    }
    assert.equal(sanitizeHttpUrl(null), null);
    assert.equal(sanitizeHttpUrl(undefined), null);
    assert.equal(sanitizeHttpUrl(123), null);
    assert.equal(sanitizeHttpUrl({ url: "https://example.com" }), null);
    assert.equal(sanitizeHttpUrl(["https://example.com"]), null);
    assert.equal(sanitizeHttpUrl("https://example.com/" + "a".repeat(2100)), null);
});

test("safeHttpHref returns undefined for unsafe input", () => {
    assert.equal(safeHttpHref("javascript:alert(1)"), undefined);
    assert.equal(safeHttpHref(""), undefined);
    assert.equal(safeHttpHref("https://example.com"), "https://example.com/");
});
