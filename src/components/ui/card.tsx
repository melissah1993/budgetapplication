import type { ComponentPropsWithoutRef, ElementType } from "react";
import styles from "./card.module.css";

type CardVariant = "default" | "emphasis" | "subtle";
type CardPadding = "none" | "medium" | "large";

type CardProps<T extends ElementType> = {
  as?: T;
  /** `emphasis` is reserved for the one primary metric on a screen. */
  variant?: CardVariant;
  padding?: CardPadding;
} & Omit<ComponentPropsWithoutRef<T>, "as">;

/** Bordered surface. The single card treatment for the whole app. */
export function Card<T extends ElementType = "div">({
  as,
  variant = "default",
  padding = "medium",
  className,
  ...rest
}: CardProps<T>) {
  const Component: ElementType = as ?? "div";
  return (
    <Component
      className={[styles.card, styles[variant], styles[padding], className]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    />
  );
}
