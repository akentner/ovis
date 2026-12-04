import type { ComponentProps } from "react";
import { withBase } from "../lib/basePath.ts";

export function OvisMark({ className, ...rest }: ComponentProps<"img">) {
  return <img src={withBase("/icons/icon-192.png?v=mono1")} alt="" {...rest} className={`ovis-mark${className ? ` ${className}` : ""}`} />;
}
