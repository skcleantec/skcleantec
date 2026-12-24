import {
  CLEAN_SECRETARY_LOGO_ALT,
  CLEAN_SECRETARY_LOGO_ASPECT,
  CLEAN_SECRETARY_LOGO_ON_LIGHT_SRC,
  CLEAN_SECRETARY_LOGO_SRC,
} from '@shared/brandLogo';

type TenantBrandLogoProps = {
  /** 표시 높이(px). 가로는 비율 유지 */
  height?: number;
  className?: string;
  /** on-dark: 다크 GNB(기본, 흰 글자). on-light: 밝은 배경(파란 글자) */
  surface?: 'on-dark' | 'on-light';
};

/**
 * 청소비서 공식 로고 v2 — GNB·로그인 등 단일 자산 (`/brand/logo/wordmark-*.png`, 투명 PNG).
 */
export function TenantBrandLogo({
  height = 30,
  className = '',
  surface = 'on-dark',
}: TenantBrandLogoProps) {
  return (
    <img
      src={surface === 'on-light' ? CLEAN_SECRETARY_LOGO_ON_LIGHT_SRC : CLEAN_SECRETARY_LOGO_SRC}
      alt={CLEAN_SECRETARY_LOGO_ALT}
      width={Math.round(height * CLEAN_SECRETARY_LOGO_ASPECT)}
      height={height}
      className={['block w-auto max-w-[min(168px,42vw)] shrink-0 object-contain object-left', className]
        .filter(Boolean)
        .join(' ')}
      style={{ height }}
      decoding="async"
    />
  );
}
