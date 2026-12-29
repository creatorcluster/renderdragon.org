export const SITE_URL = "https://renderdragon.org";
export const DEFAULT_OG_IMAGE = "/ogimg-0681e32b.png";

// Uptime Kuma's RenderDragon status page, the public status page linked from the footer.
export const STATUS_PAGE_URL = "https://status.codersoft.xyz/";

const OG_IMAGE_DIMENSIONS: Record<string, { width: number; height: number }> = {
  [DEFAULT_OG_IMAGE]: { width: 1920, height: 1080 },
  [`${SITE_URL}${DEFAULT_OG_IMAGE}`]: { width: 1920, height: 1080 },
  "/renderdragon.png": { width: 900, height: 650 },
};

export function getOgImageDimensions(image: string) {
  if (OG_IMAGE_DIMENSIONS[image]) return OG_IMAGE_DIMENSIONS[image];
  // Every per-page social card under /ogimg/ is 1000x525.
  if (image.startsWith("/ogimg/")) return { width: 1000, height: 525 };
  return undefined;
}
