import type { SVGProps } from "react";
type Props = SVGProps<SVGSVGElement> & { size?: number };
function Icon({ size = 20, children, ...props }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}
export const ArrowRight = (p: Props) => (
  <Icon {...p}>
    <path d="M4 12h16m-6-6 6 6-6 6" />
  </Icon>
);
export const Check = (p: Props) => (
  <Icon {...p}>
    <path d="m5 12 4 4L19 6" />
  </Icon>
);
export const Search = (p: Props) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="6" />
    <path d="m15 15 6 6" />
  </Icon>
);
export const Compass = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m16 8-3 5-5 3 3-5z" />
  </Icon>
);
export const History = (p: Props) => (
  <Icon {...p}>
    <path d="M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v6l4 2" />
  </Icon>
);
export const FlaskConical = (p: Props) => (
  <Icon {...p}>
    <path d="M9 3h6m-5 0v6l-6 10q-1 2 2 2h12q3 0 2-2L14 9V3M7 15h10" />
  </Icon>
);
export const ShieldCheck = (p: Props) => (
  <Icon {...p}>
    <path d="m12 3 8 4v6q0 6-8 9-8-3-8-9V7zM8 12l3 3 5-6" />
  </Icon>
);
export const LoaderCircle = (p: Props) => (
  <Icon {...p}>
    <path d="M21 12a9 9 0 1 1-6-8.5" />
  </Icon>
);
