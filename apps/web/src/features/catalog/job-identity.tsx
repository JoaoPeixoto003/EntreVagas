import type { ReactNode } from "react";

export function CompanyMark({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span className="company-mark" aria-hidden="true">
      {initials}
    </span>
  );
}

export function JobIdentity({
  company,
  children,
}: {
  company: string;
  children: ReactNode;
}) {
  return (
    <>
      <h3>{children}</h3>
      <p className="company-name">{company}</p>
    </>
  );
}
