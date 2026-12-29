import type { ReactNode } from "react";
import type { Snapshot } from "../core/types.ts";
import type { RecapSession } from "./session.ts";

export function hasTeacherQuestions(snapshot: Snapshot): boolean;

export function TeacherReview(props: {
  snapshot: Snapshot;
  forceEdit?: boolean;
  session?: RecapSession;
  children: (resolved: Snapshot) => ReactNode;
}): ReactNode;
