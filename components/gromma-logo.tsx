import Image from "next/image";

type GrommaLogoProps = {
  variant?: "horizontal" | "mark";
};

/** Official platform brand, independent of each barbershop's custom identity. */
export function GrommaLogo({ variant = "horizontal" }: GrommaLogoProps) {
  const compact = variant === "mark";
  return (
    <Image
      className={`gromma-platform-logo gromma-platform-logo--${variant}`}
      src={compact ? "/branding/gromma-mark.jpeg" : "/branding/gromma-horizontal.jpeg"}
      alt="Gromma Barber"
      width={compact ? 1016 : 1600}
      height={compact ? 1014 : 419}
      unoptimized
      loading="eager"
    />
  );
}
