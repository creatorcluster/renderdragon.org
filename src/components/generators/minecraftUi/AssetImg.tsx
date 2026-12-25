import type { ImgHTMLAttributes } from 'react';
import { resolveAssetSrc, useAssetVersion } from '@/lib/mcUi/assets';

type AssetImgProps = ImgHTMLAttributes<HTMLImageElement> & { src: string };

/** <img> that resolves runtime texture-pack overrides and updates when they change. */
export function AssetImg({ src, ...props }: AssetImgProps) {
  useAssetVersion();
  return <img src={resolveAssetSrc(src)} {...props} />;
}
