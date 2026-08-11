import {
  ShieldIcon,
  FlameIcon,
  GoalIcon,
  PackageIcon,
  GlobeIcon,
  ToolsIcon,
  GraphIcon,
  StarIcon,
  type Icon,
} from "@primer/octicons-react";
import type { GoalType } from "./setup-types";

/** Icon per goal type. Shared between the goals step and the review screen. */
export const GOAL_TYPE_ICON: Record<GoalType, Icon> = {
  emergency_fund: ShieldIcon,
  debt_payoff: FlameIcon,
  savings: GoalIcon,
  future_purchase: PackageIcon,
  travel: GlobeIcon,
  home_project: ToolsIcon,
  retirement: GraphIcon,
  custom: StarIcon,
};
