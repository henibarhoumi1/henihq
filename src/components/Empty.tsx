import type { ReactNode } from "react";
import { Icon } from "./Icon";

/** A whole page or list with nothing in it yet: what it's for, and the one thing to do first. */
export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="es-icon">
        <Icon name={icon} size={22} />
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
