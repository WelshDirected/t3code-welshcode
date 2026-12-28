import type { SVGProps } from "react";

/** The shield mark. `plain` draws it in the text color, for rows of muted icons. */
export function WelshMark({
  plain = false,
  ...props
}: SVGProps<SVGSVGElement> & { plain?: boolean }) {
  return (
    <svg {...props} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M3 5l11-3 11 3v12c0 5-5 8-11 9C8 25 3 22 3 17z"
        fill={plain ? undefined : "#d8352f"}
        stroke={plain ? "currentColor" : undefined}
        strokeWidth={plain ? 2 : undefined}
        strokeLinejoin="round"
      />
      <path
        d="M8 9l3 10 3-7 3 7 3-10"
        stroke={plain ? "currentColor" : "#fff"}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
