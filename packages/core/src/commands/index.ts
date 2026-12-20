import type { Command } from "../registry.ts";
import { contactCommands } from "./contacts.ts";
import { costCommands } from "./costs.ts";
import { diaryCommands } from "./diary.ts";
import { documentCommands } from "./documents.ts";
import { loanCommands } from "./loans.ts";
import { positionCommands } from "./positions.ts";
import { projectCommands } from "./project.ts";
import { scheduleCommands } from "./schedule.ts";
import { taskCommands } from "./tasks.ts";
import { wikiCommands } from "./wiki.ts";

export const commands: Command[] = [
  ...projectCommands,
  ...positionCommands,
  ...contactCommands,
  ...diaryCommands,
  ...scheduleCommands,
  ...costCommands,
  ...loanCommands,
  ...documentCommands,
  ...wikiCommands,
  ...taskCommands,
];
