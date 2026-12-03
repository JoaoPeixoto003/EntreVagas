import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function PageHeading({
  title,
  intro,
  action,
}: {
  title: string;
  intro?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {intro && <p className="lead">{intro}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="icon-tile">
        <Icon size={21} />
      </span>
      <div>
        <h3>{title}</h3>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}

const formatter = new Intl.DateTimeFormat("pt-PT", { dateStyle: "medium" });
const quantity = new Intl.NumberFormat("pt-PT", { useGrouping: "always" });
export const formatCount = (value: number) => quantity.format(value);
const dateTime = new Intl.DateTimeFormat("pt-PT", {
  dateStyle: "medium",
  timeStyle: "short",
});
export function formatDate(date: string, includeTime = false) {
  return (includeTime ? dateTime : formatter).format(new Date(date));
}
