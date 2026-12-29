import type { ReactNode } from "react";

interface AuthHeadingProps {
  title: string;
  subtitle: ReactNode;
  /** Identifiant du titre pour relier la section englobante (aria-labelledby). */
  id?: string;
}

export default function AuthHeading({ title, subtitle, id }: AuthHeadingProps) {
  return (
    <>
      <h1 id={id} className="text-2xl font-semibold leading-tight md:text-2xl">{title}</h1>
      <p className="mb-5 mt-1 text-content-secondary">{subtitle}</p>
    </>
  );
}
