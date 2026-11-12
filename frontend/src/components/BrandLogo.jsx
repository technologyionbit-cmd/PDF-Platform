import logoHorizontalLight from '../assets/brand/fileaholic-logo-horizontal-light.svg';
import logoHorizontalDark from '../assets/brand/fileaholic-logo-horizontal-dark.svg';
import logoCompactLight from '../assets/brand/fileaholic-logo-compact-light.svg';
import logoCompactDark from '../assets/brand/fileaholic-logo-compact-dark.svg';
import iconLight from '../assets/brand/fileaholic-icon-light.svg';
import iconDark from '../assets/brand/fileaholic-icon-dark.svg';

const SOURCES = {
  horizontal: { light: logoHorizontalLight, dark: logoHorizontalDark },
  compact: { light: logoCompactLight, dark: logoCompactDark },
  icon: { light: iconLight, dark: iconDark },
};

/**
 * Official Fileaholic logo. Use this component instead of referencing logo files directly.
 *
 * variant: 'horizontal' (default) | 'compact' | 'icon'
 * theme:   'light' (for light backgrounds, default) | 'dark' (for dark backgrounds)
 * height:  rendered height in px; width follows the logo's aspect ratio.
 *          Minimum sizes: horizontal 20px, compact 20px, icon 16px (see BRAND_GUIDELINES.md).
 */
export default function BrandLogo({ variant = 'horizontal', theme = 'light', height = 32, className = '' }) {
  const src = (SOURCES[variant] || SOURCES.horizontal)[theme === 'dark' ? 'dark' : 'light'];
  return (
    <img
      src={src}
      alt="Fileaholic"
      height={height}
      className={`brand-logo ${className}`.trim()}
      style={{ height, width: 'auto', display: 'block' }}
      draggable="false"
    />
  );
}
