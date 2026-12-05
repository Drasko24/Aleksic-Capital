/**
 * Single line-icon family (1.5px stroke, 24px grid). Decorative by default
 * (aria-hidden); pass `label` when an icon is the only content of a control.
 */
const paths = {
  'arrow-right': <path d="M4 12h15m-5.5-6 6 6-6 6" />,
  'arrow-left': <path d="M20 12H5m5.5-6-6 6 6 6" />,
  'arrow-up-right': <path d="M7 17 17 7M8.5 7H17v8.5" />,
  'chevron-left': <path d="m14.5 6-6 6 6 6" />,
  'chevron-right': <path d="m9.5 6 6 6-6 6" />,
  'chevron-down': <path d="m6 9.5 6 6 6-6" />,
  heart: (
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />
  ),
  moon: <path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3" />
    </>
  ),
  menu: <path d="M4 7.5h16M4 12h16M4 16.5h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  message: (
    <path d="M4.5 19.5 6 15.6A7.5 7.5 0 1 1 8.6 18.3L4.5 19.5Z" />
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  share: (
    <>
      <path d="M12 15V4m-4.5 4.5L12 4l4.5 4.5" />
      <path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H16" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M4 20l1.2-4.2A8.3 8.3 0 1 1 8.2 18.9z" />
      <path d="M9.4 8.6c.1 2.3 2.8 5 5.1 5.1l1.1-1.2-1.8-.9-.8.6c-.8-.3-1.7-1.2-2-2l.6-.8-.9-1.8z" />
    </>
  ),
  viber: (
    <>
      <path d="M6.5 4.5h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-4L9 19.5V15.5H6.5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z" />
      <path d="M9.4 8.6c.1 2.3 2.8 5 5.1 5.1l1.1-1.2-1.8-.9-.8.6c-.8-.3-1.7-1.2-2-2l.6-.8-.9-1.8z" />
    </>
  ),
  instagram: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4.5" />
      <circle cx="12" cy="12" r="3.6" />
      <circle cx="16.9" cy="7.1" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  'map-pin': (
    <>
      <path d="M12 20.5s-6-5.6-6-10.5a6 6 0 0 1 12 0c0 4.9-6 10.5-6 10.5Z" />
      <circle cx="12" cy="10" r="2.2" />
    </>
  ),
  area: (
    <>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </>
  ),
  bed: (
    <>
      <path d="M3.5 18.5v-11M3.5 14h17v4.5M20.5 14v-2.5a2.5 2.5 0 0 0-2.5-2.5h-7v5" />
      <circle cx="7.2" cy="11.2" r="1.7" />
    </>
  ),
  bath: (
    <>
      <path d="M4 12h16v2.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 14.5V12ZM6 12V6.2A2.2 2.2 0 0 1 10.2 5" />
      <path d="M7.5 19l-1 1.5M16.5 19l1 1.5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  phone: (
    <path d="M8.2 4.5H5.6a1.1 1.1 0 0 0-1.1 1.2 15 15 0 0 0 13.6 13.8 1.1 1.1 0 0 0 1.2-1.1v-2.6l-3.4-1.4-1.7 1.7a11 11 0 0 1-4.9-4.9L11 9.5 9.6 6.1Z" />
  ),
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="1" />
      <path d="m4 6.5 8 6.5 8-6.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  expand: <path d="M14.5 4H20v5.5M9.5 20H4v-5.5M20 4l-6.5 6.5M4 20l6.5-6.5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.6v.4" />
    </>
  ),
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  name: IconName;
  size?: number;
  label?: string;
  className?: string;
  filled?: boolean;
}

export function Icon({ name, size = 20, label, className, filled = false }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
