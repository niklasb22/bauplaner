import type { Command } from "../registry.ts";
import { contactCommands } from "./contacts.ts";
import { costCommands } from "./costs.ts";
import { diaryCommands } from "./diary.ts";
import { positionCommands } from "./positions.ts";
import { projectCommands } from "./project.ts";
import { scheduleCommands } from "./schedule.ts";

export const commands: Command[] = [
  ...projectCommands,
  ...positionCommands,
  ...contactCommands,
  ...diaryCommands,
  ...scheduleCommands,
  ...costCommands,
];
